"""The multi-agent run: a LangGraph graph of the four agents, streaming events as it goes.

Simple version: the graph is a relay race. Planner -> Researcher -> Analyst -> Writer.
Each runner (a "node") reads what the previous ones wrote into the shared state, asks
Groq to do its job, writes its result back, and hands the baton on. Every step also
sends a small JSON event (docs/EVENTS.md) so the 3D world can show what is happening.
The shared state dict is exactly what the fountain in the game stands for.

Two things make it more than a straight line:
  - The Analyst has a real tool, a calculator (app/tools.py). The model decides when to
    use it; we run it and give the exact answer back (a small loop inside that node).
  - A review loop. After the Writer, the Planner checks the draft against its own plan.
    If it asks for changes, the draft goes BACK to the Writer with the feedback, at most
    MAX_REVISIONS times. That decision is a conditional edge in the graph:

        planner -> researcher -> analyst -> writer -> review --approve--> END
                                              ^          |
                                              +-revise---+
"""
import json
import asyncio
import re
import time
from collections.abc import Awaitable, Callable
from datetime import date
from typing import TypedDict

from langgraph.graph import END, START, StateGraph

from . import llm
from .agents import CALCULATOR_RULES, NO_SEARCH_RULES, PERSONAS, REVIEW_RULES, SEARCH_RULES
from .config import settings
from .tools import CALCULATOR_TOOL, ToolError, calculate

# Free Groq accounts have a small tokens-per-minute limit that one run can reach.
# An agent waits for it this many times, if the wait is short enough to be worth it.
MAX_WAITS = 3
MAX_WAIT_SECONDS = 90

MAX_REVISIONS = 2  # the Planner can send the draft back to the Writer at most this often
MAX_CALCULATIONS = 4  # calculator calls the Analyst may make in one run
# Time limits, in seconds since the run started. Vercel cuts a connection at 5 minutes, so:
REVIEW_DEADLINE = 150  # no new review or rewrite starts after this
RUN_SECONDS = settings.run_seconds  # the whole run stops here (0 = no limit), see run_task
MIN_WORK_SECONDS = 20  # waiting for Groq only makes sense if this much time is left afterwards

Emit = Callable[[dict], Awaitable[None]]


class OutOfTime(llm.RateLimited):
    """Groq asks us to wait longer than this run has left, so waiting would be pointless."""


class RunState(TypedDict, total=False):
    task: str
    plan: str
    research: str
    sources: list[dict]  # web pages the Researcher opened: {"title", "url"}
    analysis: str
    report: str
    review: str  # the Planner's latest feedback on the draft
    revisions: int  # how many times the draft went back to the Writer
    approved: bool
    reviewing: bool  # set by the Writer: does this draft go to the Planner for review?


# (agent, what it reads, what it writes, file name shown on the paper plane, instruction)
STEPS = [
    ("planner", [], "plan", "plan.json",
     "Task: {task}\n\nWrite the numbered plan."),
    ("researcher", ["plan"], "research", "notes.md",
     "Task: {task}\n\nPlan:\n{plan}\n\nWrite your research notes (key facts, context, uncertainties)."),
    ("analyst", ["plan", "research"], "analysis", "insights.md",
     "Task: {task}\n\nPlan:\n{plan}\n\nResearch notes:\n{research}\n\nWrite your analysis and key takeaway."),
    ("writer", ["plan", "research", "analysis"], "report", "draft.md",
     "Task: {task}\n\nPlan:\n{plan}\n\nResearch notes:\n{research}\n\nAnalysis:\n{analysis}\n\nWrite the final report."),
]
REVISE_PROMPT = (
    "\n\nYour previous draft:\n{report}\n\nPlanner reviewed it and asks for these changes:\n{review}\n\n"
    "Rewrite the whole report, fixing every point and keeping what was good."
)
REVIEW_PROMPT = (
    "Task: {task}\n\nYour plan:\n{plan}\n\nResearch notes:\n{research}\n\nWriter's draft:\n{report}\n\n"
    "Review the draft."
)
NEXT = {STEPS[i][0]: STEPS[i + 1][0] for i in range(len(STEPS) - 1)}
INTRO = {
    "planner": "New task! Let me break it into steps.",
    "researcher": "Got the plan. Let me look this up.",
    "analyst": "Notes received. Looking for the insights.",
    "writer": "I have everything. Writing the report.",
}


def _first_line(text: str, limit: int = 110) -> str:
    line = next((ln.strip(" #*-") for ln in text.splitlines() if ln.strip()), "")
    return line if len(line) <= limit else line[: limit - 1] + "…"


def today() -> str:
    """First lines of every prompt. Without this the model thinks it is still the year its training ended."""
    d = date.today()
    return (
        f"Today is {d:%d %B %Y}. \"This year\", \"now\" and \"latest\" mean {d.year}, even if what you "
        "remember is older.\n\n"
    )


def _site(url: str) -> str:
    return re.sub(r"^https?://(www\.)?", "", url).split("/")[0]


def add_sources(report: str, sources: list[dict]) -> str:
    """Finish the report: remove links nobody opened, and list the real sources at the end.

    Simple version: we don't trust the model with web addresses. A link stays only if the
    Researcher really opened that page; otherwise just its text is kept.
    """
    # The model sometimes shortens our [1](address) links to 【1】. Make them links again.
    def relink(m: re.Match) -> str:
        n = int(m.group(1))
        return f" [{n}]({sources[n - 1]['url']})" if 1 <= n <= len(sources) else ""

    report = re.sub(r"\s*【(\d+)(?:†[^】]*)?】", relink, report)
    real = {s["url"] for s in sources}
    # One level of (brackets) is allowed inside an address, e.g. .../Mercury_(planet)
    report = re.sub(
        r"\[([^\]]+)\]\((https?://(?:[^\s()]|\([^\s()]*\))+)\)",
        lambda m: m.group(0) if m.group(2) in real else m.group(1),
        report,
    )
    if not sources:
        return report
    # Square brackets in a title would break the Markdown link.
    lines = [f"{i}. [{re.sub(r'[][]', '', s['title'])}]({s['url']})" for i, s in enumerate(sources, 1)]
    return f"{report}\n\n## Sources\n\n" + "\n".join(lines)


def build_graph(emit: Emit, started: float):
    """Make the graph. `emit` sends one event to the browser."""

    def now() -> float:
        return round(time.monotonic() - started, 2)

    switched_to: dict[str, str] = {}  # agent -> backup model we already told the player about

    async def patiently(agent: str, call: Callable[[], Awaitable]):
        """Do `call()`. If Groq says "too many requests", tell the player, wait, and try again.

        llm already moves to a backup model when one model is rate limited, so a wait here
        only happens when every model is resting. When a backup model answered, the agent
        says so once, so the player knows why it may sound a little different."""
        for waits in range(MAX_WAITS + 1):
            try:
                result = await call()
            except llm.RateLimited as e:
                if waits == MAX_WAITS or e.wait > MAX_WAIT_SECONDS:
                    raise
                if RUN_SECONDS and now() + e.wait + MIN_WORK_SECONDS > RUN_SECONDS:
                    raise OutOfTime(e.wait) from e
                await emit({"t": now(), "type": "thinking", "agent": agent,
                            "text": f"Every AI model is at its limit. Waiting {round(e.wait) + 1} seconds…"})
                await asyncio.sleep(e.wait + 1)
                continue
            used = llm.model_used()
            if used and used != settings.groq_model and switched_to.get(agent) != used:
                switched_to[agent] = used
                await emit({"t": now(), "type": "thinking", "agent": agent,
                            "text": f"The main AI model hit its limit, so I switched to {used}."})
            elif used == settings.groq_model:
                switched_to.pop(agent, None)
            return result

    async def hand_over(agent: str, file: str, to: str | None = None) -> None:
        """This agent is finished: say so, and fly its file to the next one."""
        await emit({"t": now(), "type": "agent_done", "agent": agent, "text": f"Finished: {file}"})
        to = to or NEXT.get(agent)
        if to:
            await emit({"t": now(), "type": "handoff", "from": agent, "to": to, "payload": {"file": file}})

    def too_late_for_review() -> bool:
        return now() > REVIEW_DEADLINE

    async def ask_llm(agent: str, messages: list[dict], max_tokens: int, shown: str | None = None) -> str:
        """One plain model call, shown in the game as the agent using "groq.chat".

        `shown` replaces the answer's first line in the result event (e.g. for a review)."""
        await emit({
            "t": now(), "type": "tool_call", "agent": agent,
            "tool": {"name": "groq.chat", "args": f"model={settings.groq_model}"},
            "text": "Asking the language model…",
        })
        try:
            answer, tokens = await patiently(agent, lambda: llm.complete(messages, max_tokens=max_tokens))
        except OutOfTime:
            raise  # run_task ends the run, and may still have a draft to hand over
        except llm.LLMError as e:
            await emit({"t": now(), "type": "error", "agent": agent, "tool": {"name": "groq.chat"}, "text": str(e)})
            raise
        await emit({"t": now(), "type": "tool_result", "agent": agent, "text": shown or _first_line(answer), "tokens": tokens})
        return answer

    async def analyse_with_calculator(messages: list[dict]) -> str | None:
        """The Analyst's tool loop: the model may call the calculator a few times, then answers.

        Simple version: we ask the model; if it says "calculator: 1.8/1.2", we work that out,
        add the answer to the conversation and ask again, until it writes its analysis.
        Returns None if tool calling itself does not work, so the caller can fall back to a
        plain answer. Rate limits are waited out (patiently) and other errors stop the run."""
        used = 0
        for _ in range(MAX_CALCULATIONS + 2):
            last = used >= MAX_CALCULATIONS  # out of calculations: the model must answer now
            try:
                # The tool stays in every request, also the last one: the conversation already holds
                # tool calls and their results, and the API wants their tool defined. "none" makes
                # the model write its answer instead of asking for another calculation.
                turn = await patiently("analyst", lambda: llm.complete_with_tools(
                    messages, [CALCULATOR_TOOL], max_tokens=1400, tool_choice="none" if last else "auto"))
            except llm.RateLimited:
                raise
            except llm.LLMError:
                return None  # tool calling failed: the caller asks for a plain answer instead
            if not turn.calls:
                if turn.tokens:
                    await emit({"t": now(), "type": "tool_result", "agent": "analyst", "text": _first_line(turn.text), "tokens": turn.tokens})
                return turn.text
            messages.append(turn.message)
            tokens = turn.tokens  # shown once, on the first result of this turn
            for call in turn.calls:
                # Every call needs an answer (the API refuses a conversation with an unanswered
                # call), so a call we won't run still gets one, as an error the model can read.
                if call["name"] != CALCULATOR_TOOL["function"]["name"]:
                    messages.append({"role": "tool", "tool_call_id": call["id"],
                                     "content": f"Error: there is no tool called {call['name']}. Only calculator exists."})
                    continue
                if used >= MAX_CALCULATIONS:
                    messages.append({"role": "tool", "tool_call_id": call["id"],
                                     "content": "Error: no calculations left. Write your analysis with the answers you have."})
                    continue
                try:
                    expression = str(json.loads(call["arguments"]).get("expression", ""))
                except (ValueError, AttributeError):
                    expression = ""
                await emit({
                    "t": now(), "type": "tool_call", "agent": "analyst",
                    "tool": {"name": "calculator", "args": expression[:120]}, "text": f"Calculating {expression[:60]}",
                })
                try:
                    result = calculate(expression)
                    shown = f"{expression} = {result}"
                except ToolError as e:
                    result = f"Error: {e}"
                    shown = f"Calculator: {e}"
                used += 1
                await emit({"t": now(), "type": "tool_result", "agent": "analyst", "text": shown[:160], "tokens": tokens})
                tokens = 0
                messages.append({"role": "tool", "tool_call_id": call["id"], "content": result})
        return ""

    async def web_research(user_prompt: str) -> tuple[str, list[dict]] | None:
        """The Researcher's web search. Returns None if it fails, so the run can go on without it."""
        await emit({
            "t": now(), "type": "tool_call", "agent": "researcher",
            "tool": {"name": "web_search", "args": "engine=groq"}, "text": "Searching the web…",
        })
        system = PERSONAS["researcher"] + SEARCH_RULES
        try:
            messages = [{"role": "system", "content": system}, {"role": "user", "content": user_prompt}]
            found = await patiently("researcher", lambda: llm.search(messages))
        except llm.LLMError as e:
            await emit({"t": now(), "type": "tool_result", "agent": "researcher",
                        "text": f"No web results, using what I already know. ({e})"})
            return None
        searched = ", ".join(f"“{q}”" for q in found.queries)
        read = ", ".join(_site(s["url"]) for s in found.sources)
        text = f"Searched {searched or 'the web'}" + (f" and read {read}" if read else "")
        await emit({"t": now(), "type": "tool_result", "agent": "researcher", "text": text, "tokens": found.tokens})
        return found.text, found.sources

    def will_review(state: RunState) -> bool:
        """Does the draft the Writer is about to hand in go to the Planner for review?"""
        return state.get("revisions", 0) < MAX_REVISIONS and not too_late_for_review()

    def make_node(agent: str, reads: list[str], writes: str, file: str, prompt: str):
        # One LangGraph node per STEPS row. The node reads the shared `state`, asks the model,
        # and returns only what it adds ({writes: answer}); LangGraph merges that into the state.
        async def node(state: RunState) -> RunState:
            revising = agent == "writer" and bool(state.get("review"))
            intro = "Got Planner's notes. Rewriting the report." if revising else INTRO[agent]
            await emit({"t": now(), "type": "agent_start", "agent": agent, "text": intro})
            user_prompt = today() + prompt.format(**{k: state.get(k, "") for k in ["task", *reads]})
            if revising:
                user_prompt += REVISE_PROMPT.format(report=state.get("report", ""), review=state.get("review", ""))
            persona = PERSONAS[agent]
            if agent == "researcher":
                found = await web_research(user_prompt)
                if found:
                    answer, sources = found
                    await hand_over(agent, file)
                    return {writes: answer, "sources": sources}
                persona += NO_SEARCH_RULES
            messages = [{"role": "system", "content": persona}, {"role": "user", "content": user_prompt}]

            answer = None
            if agent == "analyst":
                await emit({"t": now(), "type": "thinking", "agent": agent, "text": "Checking the numbers with my calculator…"})
                messages[0]["content"] += CALCULATOR_RULES
                answer = await analyse_with_calculator(messages)
                if not answer:  # tools not available (or no answer): one plain call, no calculator
                    messages = [{"role": "system", "content": persona}, {"role": "user", "content": user_prompt}]
            if not answer:
                answer = await ask_llm(agent, messages, 1800 if agent == "writer" else 1200)

            if agent == "writer":
                reviewing = will_review(state)
                if reviewing:
                    await hand_over(agent, file, to="planner")  # the draft flies to the Planner
                else:
                    await hand_over(agent, "report.md")
                return {writes: answer, "reviewing": reviewing}
            await hand_over(agent, file)
            return {writes: answer}

        return node

    async def review(state: RunState) -> RunState:
        """The Planner checks the Writer's draft against its plan: approve, or send it back."""
        rnd = state.get("revisions", 0) + 1
        await emit({"t": now(), "type": "agent_start", "agent": "planner",
                    "text": "The draft is here. Checking it against my plan."})
        messages = [
            {"role": "system", "content": PERSONAS["planner"] + REVIEW_RULES},
            {"role": "user", "content": today() + REVIEW_PROMPT.format(**{k: state.get(k, "") for k in ("task", "plan", "research", "report")})},
        ]
        answer = await ask_llm("planner", messages, 900, shown="Draft reviewed.")
        verdict, feedback = read_review(answer)
        if verdict == "revise" and too_late_for_review():
            verdict, feedback = "approve", "Out of time for another round, so this version goes out."
        await emit({"t": now(), "type": "review", "agent": "planner", "verdict": verdict, "round": rnd,
                    "text": _first_line(feedback) if verdict == "revise" else (feedback or "Looks good. Approved!")})
        if verdict == "approve":
            await emit({"t": now(), "type": "agent_done", "agent": "planner", "text": "Approved the report"})
            return {"approved": True}
        await hand_over("planner", "feedback.md", to="writer")  # the feedback flies back
        return {"approved": False, "review": feedback, "revisions": rnd}

    def after_writer(state: RunState) -> str:
        # The Writer already decided (and flew its plane accordingly); just follow that.
        return "review" if state.get("reviewing") else END

    def after_review(state: RunState) -> str:
        return END if state.get("approved") else "writer"

    g = StateGraph(RunState)
    for agent, reads, writes, file, prompt in STEPS:
        g.add_node(agent, make_node(agent, reads, writes, file, prompt))
    g.add_node("review", review)
    g.add_edge(START, STEPS[0][0])
    for a, b in NEXT.items():
        g.add_edge(a, b)
    g.add_conditional_edges("writer", after_writer, ["review", END])
    g.add_conditional_edges("review", after_review, ["writer", END])
    return g.compile()


def read_review(answer: str) -> tuple[str, str]:
    """Split the Planner's review into ("approve" | "revise", feedback text).

    Anything unclear counts as approve: a confused review should never trap the
    report in an endless loop."""
    m = re.search(r"VERDICT\W*(APPROVE|REVISE)", answer, re.IGNORECASE)
    verdict = m.group(1).lower() if m else "approve"
    feedback = answer[m.end():].strip() if m else answer.strip()
    if verdict == "revise" and not feedback:
        verdict = "approve"  # "revise" with nothing to fix is not actionable
    return verdict, feedback


async def run_task(task: str, emit: Emit) -> None:
    """Run the whole workflow for `task`, sending events through `emit`.

    Simple version: the run has a clock. If it is not finished after RUN_SECONDS we stop it
    ourselves, before the host cuts the connection without a word. Is there already a draft
    (the Planner was still reviewing it, or the Writer was improving it)? Then the player gets
    that draft. Otherwise the agent that was busy says that time ran out.
    """
    started = time.monotonic()
    busy = STEPS[0][0]  # the agent working right now
    explained = False  # did an agent already say what went wrong?

    async def watched(event: dict) -> None:
        nonlocal busy, explained
        if event["type"] == "agent_start":
            busy = event["agent"]
        explained = explained or event["type"] == "error"
        await emit(event)

    async def send(kind: str, **fields) -> None:
        await watched({"t": round(time.monotonic() - started, 2), "type": kind, **fields})

    await emit({"t": 0.0, "type": "run_start"})
    graph = build_graph(watched, started)
    state: RunState = {"task": task}  # the shared state after the latest finished step
    clock = asyncio.timeout(RUN_SECONDS or None)
    try:
        async with clock:
            async for state in graph.astream({"task": task}, stream_mode="values"):
                pass
    except (TimeoutError, OutOfTime) as e:
        if isinstance(e, TimeoutError) and not clock.expired():
            raise  # some other timeout, not our clock
        if not state.get("report"):
            limit = f"{RUN_SECONDS / 60:g}-minute limit"
            why = (
                f"Every AI model is busy, and waiting for one would go past the {limit} for a run."
                if isinstance(e, OutOfTime) else f"This run reached its {limit} before the report was written."
            )
            await send("error", agent=busy, text=f"{why} Try again in a few minutes.")
            await send("run_done", text="Run stopped: out of time.")
            return
        await send("agent_done", agent=busy, text="Out of time, so the last finished draft goes out.")
    except llm.LLMError as e:
        if not explained:
            await send("error", agent=busy, text=str(e))
        await send("run_done", text="Run stopped because of an error.")
        return
    await send("run_done", report=add_sources(state.get("report", ""), state.get("sources", [])))
