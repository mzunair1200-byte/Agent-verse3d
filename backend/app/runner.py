"""The multi-agent run: a LangGraph graph of the four agents, streaming events as it goes.

Simple version: the graph is a relay race. Planner -> Researcher -> Analyst -> Writer.
Each runner (a "node") reads what the previous ones wrote into the shared state, asks
Groq to do its job, writes its result back, and hands the baton on. Every step also
sends a small JSON event (docs/EVENTS.md) so the 3D world can show what is happening.
The shared state dict is exactly what the fountain in the game stands for.
"""
import asyncio
import re
import time
from collections.abc import Awaitable, Callable
from datetime import date
from typing import TypedDict

from langgraph.graph import END, START, StateGraph

from . import llm
from .agents import NO_SEARCH_RULES, PERSONAS, SEARCH_RULES
from .config import settings

# Free Groq accounts have a small tokens-per-minute limit that one run can reach.
# An agent waits for it this many times, if the wait is short enough to be worth it.
MAX_WAITS = 3
MAX_WAIT_SECONDS = 90

Emit = Callable[[dict], Awaitable[None]]


class RunState(TypedDict, total=False):
    task: str
    plan: str
    research: str
    sources: list[dict]  # web pages the Researcher opened: {"title", "url"}
    analysis: str
    report: str


# (agent, what it reads, what it writes, file name shown on the paper plane, instruction)
STEPS = [
    ("planner", [], "plan", "plan.json",
     "Task: {task}\n\nWrite the numbered plan."),
    ("researcher", ["plan"], "research", "notes.md",
     "Task: {task}\n\nPlan:\n{plan}\n\nWrite your research notes (key facts, context, uncertainties)."),
    ("analyst", ["plan", "research"], "analysis", "insights.md",
     "Task: {task}\n\nPlan:\n{plan}\n\nResearch notes:\n{research}\n\nWrite your analysis and key takeaway."),
    ("writer", ["plan", "research", "analysis"], "report", "report.md",
     "Task: {task}\n\nPlan:\n{plan}\n\nResearch notes:\n{research}\n\nAnalysis:\n{analysis}\n\nWrite the final report."),
]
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

    async def patiently(agent: str, call: Callable[[], Awaitable]):
        """Do `call()`. If Groq says "too many requests", tell the player, wait, and try again."""
        for waits in range(MAX_WAITS + 1):
            try:
                return await call()
            except llm.RateLimited as e:
                if waits == MAX_WAITS or e.wait > MAX_WAIT_SECONDS:
                    raise
                await emit({"t": now(), "type": "thinking", "agent": agent,
                            "text": f"Groq's speed limit is reached. Waiting {round(e.wait) + 1} seconds…"})
                await asyncio.sleep(e.wait + 1)

    async def hand_over(agent: str, file: str) -> None:
        """This agent is finished: say so, and fly its file to the next one."""
        await emit({"t": now(), "type": "agent_done", "agent": agent, "text": f"Finished: {file}"})
        if agent in NEXT:
            await emit({"t": now(), "type": "handoff", "from": agent, "to": NEXT[agent], "payload": {"file": file}})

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

    def make_node(agent: str, reads: list[str], writes: str, file: str, prompt: str):
        async def node(state: RunState) -> RunState:
            await emit({"t": now(), "type": "agent_start", "agent": agent, "text": INTRO[agent]})
            user_prompt = today() + prompt.format(**{k: state.get(k, "") for k in ["task", *reads]})
            persona = PERSONAS[agent]
            if agent == "researcher":
                found = await web_research(user_prompt)
                if found:
                    answer, sources = found
                    await hand_over(agent, file)
                    return {writes: answer, "sources": sources}
                persona += NO_SEARCH_RULES
            await emit({
                "t": now(), "type": "tool_call", "agent": agent,
                "tool": {"name": "groq.chat", "args": f"model={settings.groq_model}"},
                "text": "Asking the language model…",
            })
            messages = [
                {"role": "system", "content": persona},
                {"role": "user", "content": user_prompt},
            ]
            try:
                answer, tokens = await patiently(
                    agent, lambda: llm.complete(messages, max_tokens=1800 if agent == "writer" else 1200)
                )
            except llm.LLMError as e:
                await emit({"t": now(), "type": "error", "agent": agent, "tool": {"name": "groq.chat"}, "text": str(e)})
                raise
            await emit({"t": now(), "type": "tool_result", "agent": agent, "text": _first_line(answer), "tokens": tokens})
            await hand_over(agent, file)
            return {writes: answer}

        return node

    g = StateGraph(RunState)
    for agent, reads, writes, file, prompt in STEPS:
        g.add_node(agent, make_node(agent, reads, writes, file, prompt))
    g.add_edge(START, STEPS[0][0])
    for a, b in NEXT.items():
        g.add_edge(a, b)
    g.add_edge(STEPS[-1][0], END)
    return g.compile()


async def run_task(task: str, emit: Emit) -> None:
    """Run the whole workflow for `task`, sending events through `emit`."""
    started = time.monotonic()
    await emit({"t": 0.0, "type": "run_start"})
    graph = build_graph(emit, started)
    try:
        final = await graph.ainvoke({"task": task})
    except llm.LLMError:
        # The failing agent already sent its own `error` event.
        await emit({"t": round(time.monotonic() - started, 2), "type": "run_done", "text": "Run stopped because of an error."})
        return
    await emit({"t": round(time.monotonic() - started, 2), "type": "run_done", "report": add_sources(final.get("report", ""), final.get("sources", []))})
