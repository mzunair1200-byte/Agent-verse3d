"""Thin wrapper around the Groq API, so the rest of the app never touches the SDK directly.

Four functions: `complete()` returns the whole answer, `complete_with_tools()` lets the model
ask for a tool (the Analyst's calculator) instead, `stream()` yields the answer piece by piece
(so chat can show the typing live), and `search()` answers after looking things up on the
web (Groq runs the search on its side, so no extra API key is needed). All raise `LLMError` with a message that is safe to
show to the user (it never contains the API key).

Every call goes through `_create()`, which switches to a backup model (settings.groq_fallbacks)
when a model hits Groq's rate limit.
"""
import json
import logging
import re
import time
from collections.abc import AsyncIterator
from contextvars import ContextVar
from dataclasses import dataclass, field

from groq import APIConnectionError, APITimeoutError, AsyncGroq, GroqError, RateLimitError

from .config import settings

# Goes to the server log (Vercel runtime logs). Never shown to the player.
log = logging.getLogger("agentverse.llm")


class LLMError(Exception):
    """Something went wrong talking to the LLM. `str(e)` is safe to show in the UI."""


class RateLimited(LLMError):
    """Groq said "too many requests". `wait` is how many seconds it asked us to wait."""

    def __init__(self, wait: float) -> None:
        self.wait = wait
        when = f"in about {round(wait / 60)} minutes" if wait >= 90 else "in a minute"
        super().__init__(f"The Groq usage limit is reached. Try again {when}.")


_client: AsyncGroq | None = None


def _get_client() -> AsyncGroq:
    global _client
    if not settings.groq_api_key:
        raise LLMError("The backend has no GROQ_API_KEY. Add it to backend/.env and restart the backend.")
    if _client is None:
        _client = AsyncGroq(api_key=settings.groq_api_key, timeout=60.0, max_retries=1)
    return _client


def _reason(e: Exception) -> tuple[int | None, str]:
    """Groq's own status code and message for a failed request, safe to show.

    Anything that looks like an API key or an organization id is masked first:
    a rate-limit text, for example, names the organization."""
    status = getattr(e, "status_code", None)
    message = getattr(e, "message", None) or str(e)
    message = re.sub(r"gsk_\w+", "gsk_***", message)  # belt and braces: hide anything that looks like a key
    message = re.sub(r"\borg_\w+", "org_***", message)
    return status, " ".join(message.split())[:500]


def _log_error(e: Exception, what: str, model: str | None = None) -> None:
    """Write WHY Groq refused a request to the server log, so a failed step can be traced.

    The API key is never part of it: we log the status code and Groq's message, not the request."""
    status, message = _reason(e)
    log.warning("Groq %s failed (model=%s, status=%s): %s", what, model or settings.groq_model, status, message)


def _log_if_cut(res, what: str, max_tokens: int) -> None:
    """A reply that stopped at max_tokens is cut off. gpt-oss spends part of max_tokens on thinking,
    so a short or empty answer often means the limit was too small, not that the model was lazy."""
    choice = res.choices[0] if res.choices else None
    if choice is not None and choice.finish_reason == "length":
        used = res.usage.completion_tokens if res.usage else "?"
        chars = len(choice.message.content or "")
        log.warning("Groq %s reply was cut off at max_tokens=%s (model=%s, completion_tokens=%s, answer chars=%s)",
                    what, max_tokens, settings.groq_model, used, chars)


def _our_message(e: Exception) -> str:
    """Our own sentence for a Groq failure. Groq's wording is never shown to the player.

    Simple version: we look at the status code (and a few keywords in Groq's text) to work out
    WHAT went wrong, then say it in our own words, with what the player can do about it.
    Groq's exact reason still goes to the server log (see _log_error)."""
    status, message = _reason(e)
    text = message.lower()
    if status in (401, 403) or "invalid api key" in text:
        return "Groq rejected the API key. Check GROQ_API_KEY in backend/.env."
    if "browser_search" in text or ("search" in text and "not supported" in text):
        return "Web search is not available on the current AI model, so the Researcher cannot look things up."
    if status == 404 or "decommissioned" in text or "does not exist" in text or "model_not_found" in text:
        return "The AI model this app uses is no longer available. The owner needs to pick a new model (GROQ_MODEL)."
    if status == 413 or "too large" in text or "reduce your message" in text or "context length" in text:
        return "That task was too big for the AI in one go. Try a shorter, more focused task."
    if status == 400 and ("content" in text and ("policy" in text or "filter" in text)):
        return "The AI refused this request. Try wording the task differently."
    if status is not None and status >= 500:
        return "The AI service is having a problem on its side. Try again in a minute."
    if isinstance(e, (APIConnectionError, APITimeoutError)):
        return "The connection to the AI timed out. Check the network and try again."
    return "Something went wrong while talking to the AI. Try again soon."


def _retry_after(e: RateLimitError) -> float:
    """How long Groq asks us to wait, in seconds (30 if it does not say)."""
    try:
        return float(e.response.headers.get("retry-after", 30))
    except (ValueError, AttributeError):
        return 30.0


def _friendly(e: Exception, what: str = "request") -> LLMError:
    if isinstance(e, RateLimitError):
        return RateLimited(_retry_after(e))
    _log_error(e, what)
    return LLMError(_our_message(e))


# ---- Switching models when one is rate limited --------------------------------------------
# Simple version: Groq gives every model its own speed and daily limits. When the main model
# says "too many requests", we rest it for as long as Groq asks and send the same request to
# the next model in the list. Only when every model is resting does the caller have to wait.

_resting: dict[str, float] = {}  # model -> time.monotonic() when it may be used again
_gone: set[str] = set()  # models Groq no longer offers (skipped until the server restarts)
_used: ContextVar[str | None] = ContextVar("groq_model_used", default=None)


def model_used() -> str | None:
    """The model that answered the latest call in this run (it may be a backup model)."""
    return _used.get()


def reset_models() -> None:
    """Forget which models are resting or gone (for tests)."""
    _resting.clear()
    _gone.clear()


def _models(search: bool = False) -> list[str]:
    """Models to try, main model first. Web search only works on the gpt-oss models."""
    names = list(dict.fromkeys([settings.groq_model, *settings.groq_fallbacks]))
    if search:
        names = [m for m in names if m.startswith("openai/gpt-oss")]
    return [m for m in names if m not in _gone]


def _is_gone(e: GroqError) -> bool:
    status, message = _reason(e)
    text = message.lower()
    return status == 404 or any(w in text for w in ("decommissioned", "model_not_found", "does not exist"))


async def _create(what: str, search: bool = False, **kwargs):
    """Send one chat request, moving to the next model whenever one is rate limited."""
    waits: list[float] = []
    last: GroqError | None = None
    for model in _models(search):
        rest = _resting.get(model, 0) - time.monotonic()
        if rest > 0:
            waits.append(rest)
            continue
        try:
            res = await _get_client().chat.completions.create(model=model, **kwargs)
        except RateLimitError as e:
            wait = _retry_after(e)
            _resting[model] = time.monotonic() + wait
            waits.append(wait)
            log.info("Groq %s: %s is rate limited for %.0fs, trying the next model", what, model, wait)
            continue
        except GroqError as e:
            if not _is_gone(e):
                _log_error(e, what, model)
                raise LLMError(_our_message(e)) from e
            _gone.add(model)
            _log_error(e, what, model)
            last = e
            continue
        _used.set(model)
        return res
    if waits:
        raise RateLimited(min(waits))
    if last is not None:
        raise _friendly(last, what) from last
    raise LLMError("No AI model is set up. The owner needs to set GROQ_MODEL.")


async def complete(messages: list[dict], max_tokens: int = 1200) -> tuple[str, int]:
    """Return (answer text, tokens used)."""
    res = await _create("chat", messages=messages, max_tokens=max_tokens, temperature=0.5)
    _log_if_cut(res, "chat", max_tokens)
    tokens = res.usage.total_tokens if res.usage else 0
    return (res.choices[0].message.content or "").strip(), tokens


@dataclass
class ToolTurn:
    """One answer from the model when it may call tools.

    Either `calls` is empty and `text` is the final answer, or `calls` lists the tools it
    wants run ({"id", "name", "arguments"}). `message` is the model's turn exactly as it must
    be sent back in the conversation, before our tool results."""
    text: str
    calls: list[dict]
    tokens: int
    message: dict


async def complete_with_tools(
    messages: list[dict], tools: list[dict], max_tokens: int = 1200, tool_choice: str = "auto"
) -> ToolTurn:
    """Like complete(), but the model may ask to run one of `tools` instead of answering.

    `tool_choice="none"` keeps the tools in the request (the conversation already holds tool
    calls and results, which need their tool defined) but tells the model to answer in text now."""
    res = await _create("tool call", messages=messages, max_tokens=max_tokens, temperature=0.3,
                        tools=tools, tool_choice=tool_choice)
    _log_if_cut(res, "tool call", max_tokens)
    msg = res.choices[0].message
    calls = [
        {"id": c.id, "name": c.function.name, "arguments": c.function.arguments or "{}"}
        for c in (msg.tool_calls or [])
    ]
    message = {"role": "assistant", "content": msg.content or ""}
    if calls:
        message["tool_calls"] = [
            {"id": c["id"], "type": "function", "function": {"name": c["name"], "arguments": c["arguments"]}} for c in calls
        ]
    return ToolTurn((msg.content or "").strip(), calls, res.usage.total_tokens if res.usage else 0, message)


@dataclass
class SearchResult:
    text: str  # the answer, with citations as Markdown links
    tokens: int
    queries: list[str] = field(default_factory=list)  # what was typed into the search engine
    sources: list[dict] = field(default_factory=list)  # pages actually opened: {"title", "url"}


async def search(messages: list[dict], max_tokens: int = 2500) -> SearchResult:
    """Answer using a real web search."""
    res = await _create("web search", search=True, messages=messages, max_tokens=max_tokens, temperature=0.3,
                        reasoning_effort="low", tools=[{"type": "browser_search"}], tool_choice="required")
    _log_if_cut(res, "web search", max_tokens)
    msg = res.choices[0].message
    text = (msg.content or "").strip()
    if not text:
        raise LLMError("The web search returned nothing.")
    tools = [t if isinstance(t, dict) else t.model_dump() for t in (getattr(msg, "executed_tools", None) or [])]
    text, queries, sources = read_search(text, tools)
    return SearchResult(text, res.usage.total_tokens if res.usage else 0, queries, sources)


def read_search(text: str, tools: list[dict]) -> tuple[str, list[str], list[dict]]:
    """Turn Groq's raw search log into (text with real links, queries, opened pages).

    The log lists every step the model took: searches, and pages it opened. The model cites
    them as 【1†L19-L22】, meaning "screen 1, lines 19-22". Every step that showed something is one
    screen (counted from 0); a failed step shows nothing and gets no number. We put the address of
    that screen's page there, so a citation can only point to a page that was really opened.
    """
    queries: list[str] = []
    titles: dict[str, str] = {}  # url -> title, from the search results
    pages: dict[int, str] = {}  # screen number -> url of the page it showed
    screen = -1
    for tool in tools:
        # A screen starts with "URL: ..."; a long address is pushed to the next numbered line.
        shown = re.match(r"\s*(?:L0:\s*)?(?:L1:\s*)?URL:\s*(?:L2:\s*)?(\S+)", tool.get("output") or "")
        if shown:
            screen += 1
        try:
            args = json.loads(tool.get("arguments") or "{}")
        except ValueError:
            args = {}
        kind = str(tool.get("name") or tool.get("type"))
        if "search" in kind:
            for r in (tool.get("search_results") or {}).get("results") or []:
                titles[r.get("url")] = r.get("title") or ""
            if args.get("query"):
                queries.append(str(args["query"]))
        elif shown and "find" in kind:  # "find in page" shows a part of a page opened earlier
            if args.get("cursor") in pages:
                pages[screen] = pages[args["cursor"]]
        elif shown and shown.group(1).startswith(("http://", "https://")):
            pages[screen] = shown.group(1)

    urls = list(dict.fromkeys(pages.values()))  # each page once, in the order it was opened
    sources = [{"title": titles.get(u) or re.sub(r"^https?://(www\.)?", "", u).split("/")[0], "url": u} for u in urls]

    def link(m: re.Match) -> str:
        url = pages.get(int(m.group(1)))
        return f" [{urls.index(url) + 1}]({url})" if url else ""

    text = re.sub(r"\s*【(\d+)†[^】]*】", link, text)
    return text, queries, sources


async def stream(messages: list[dict], max_tokens: int = 800) -> AsyncIterator[str]:
    """Yield the answer in small text chunks as the model writes it."""
    resp = await _create("chat stream", messages=messages, max_tokens=max_tokens, temperature=0.7, stream=True)
    try:
        async for chunk in resp:
            if chunk.choices and chunk.choices[0].delta.content:
                yield chunk.choices[0].delta.content
    except GroqError as e:
        raise _friendly(e, "chat stream") from e
