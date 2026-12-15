"""The multi-agent run: a LangGraph graph of the four agents, streaming events as it goes.

Simple version: the graph is a relay race. Planner -> Researcher -> Analyst -> Writer.
Each runner (a "node") reads what the previous ones wrote into the shared state, asks
Groq to do its job, writes its result back, and hands the baton on. Every step also
sends a small JSON event (docs/EVENTS.md) so the 3D world can show what is happening.
The shared state dict is exactly what the fountain in the game stands for.
"""
import time
from collections.abc import Awaitable, Callable
from typing import TypedDict

from langgraph.graph import END, START, StateGraph

from . import llm
from .agents import PERSONAS
from .config import settings

Emit = Callable[[dict], Awaitable[None]]


class RunState(TypedDict, total=False):
    task: str
    plan: str
    research: str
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
    "researcher": "Got the plan. Digging into the background.",
    "analyst": "Notes received. Looking for the insights.",
    "writer": "I have everything. Writing the report.",
}


def _first_line(text: str, limit: int = 110) -> str:
    line = next((ln.strip(" #*-") for ln in text.splitlines() if ln.strip()), "")
    return line if len(line) <= limit else line[: limit - 1] + "…"


def build_graph(emit: Emit, started: float):
    """Make the graph. `emit` sends one event to the browser."""

    def now() -> float:
        return round(time.monotonic() - started, 2)

    def make_node(agent: str, reads: list[str], writes: str, file: str, prompt: str):
        async def node(state: RunState) -> RunState:
            await emit({"t": now(), "type": "agent_start", "agent": agent, "text": INTRO[agent]})
            await emit({
                "t": now(), "type": "tool_call", "agent": agent,
                "tool": {"name": "groq.chat", "args": f"model={settings.groq_model}"},
                "text": "Asking the language model…",
            })
            messages = [
                {"role": "system", "content": PERSONAS[agent]},
                {"role": "user", "content": prompt.format(**{k: state.get(k, "") for k in ["task", *reads]})},
            ]
            try:
                answer, tokens = await llm.complete(messages, max_tokens=1800 if agent == "writer" else 1200)
            except llm.LLMError as e:
                await emit({"t": now(), "type": "error", "agent": agent, "tool": {"name": "groq.chat"}, "text": str(e)})
                raise
            await emit({"t": now(), "type": "tool_result", "agent": agent, "text": _first_line(answer), "tokens": tokens})
            await emit({"t": now(), "type": "agent_done", "agent": agent, "text": f"Finished: {file}"})
            if agent in NEXT:
                await emit({"t": now(), "type": "handoff", "from": agent, "to": NEXT[agent], "payload": {"file": file}})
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
    await emit({"t": round(time.monotonic() - started, 2), "type": "run_done", "report": final.get("report", "")})
