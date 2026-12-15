"""Thin wrapper around the Groq API, so the rest of the app never touches the SDK directly.

Two functions: `complete()` returns the whole answer, `stream()` yields it piece by piece
(so chat can show the typing live). Both raise `LLMError` with a message that is safe to
show to the user (it never contains the API key).
"""
from collections.abc import AsyncIterator

from groq import AsyncGroq, GroqError

from .config import settings


class LLMError(Exception):
    """Something went wrong talking to the LLM. `str(e)` is safe to show in the UI."""


_client: AsyncGroq | None = None


def _get_client() -> AsyncGroq:
    global _client
    if not settings.groq_api_key:
        raise LLMError("The backend has no GROQ_API_KEY yet. Add it to backend/.env and restart.")
    if _client is None:
        _client = AsyncGroq(api_key=settings.groq_api_key, timeout=45.0, max_retries=1)
    return _client


def _friendly(e: Exception) -> LLMError:
    text = str(e).lower()
    if "401" in text or "invalid api key" in text:
        return LLMError("Groq rejected the API key. Check GROQ_API_KEY in backend/.env.")
    if "429" in text or "rate limit" in text:
        return LLMError("Groq rate limit reached. Wait a moment and try again.")
    return LLMError("The language model is not reachable right now. Try again in a moment.")


async def complete(messages: list[dict], max_tokens: int = 1200) -> tuple[str, int]:
    """Return (answer text, tokens used)."""
    try:
        res = await _get_client().chat.completions.create(
            model=settings.groq_model, messages=messages, max_tokens=max_tokens, temperature=0.5
        )
    except GroqError as e:
        raise _friendly(e) from e
    tokens = res.usage.total_tokens if res.usage else 0
    return (res.choices[0].message.content or "").strip(), tokens


async def stream(messages: list[dict], max_tokens: int = 800) -> AsyncIterator[str]:
    """Yield the answer in small text chunks as the model writes it."""
    try:
        resp = await _get_client().chat.completions.create(
            model=settings.groq_model, messages=messages, max_tokens=max_tokens, temperature=0.7, stream=True
        )
        async for chunk in resp:
            if chunk.choices and chunk.choices[0].delta.content:
                yield chunk.choices[0].delta.content
    except GroqError as e:
        raise _friendly(e) from e
