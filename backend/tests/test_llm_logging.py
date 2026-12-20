"""When Groq refuses a request, the server log says why (the player still sees a friendly message)."""
import asyncio
import logging
from types import SimpleNamespace

import groq
import httpx
import pytest

from app import llm


class FakeCompletions:
    def __init__(self, result):
        self.result = result

    async def create(self, **kwargs):
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


def use_fake_client(monkeypatch, result):
    client = SimpleNamespace(chat=SimpleNamespace(completions=FakeCompletions(result)))
    monkeypatch.setattr(llm, "_get_client", lambda: client)


def bad_request(message):
    req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
    return groq.BadRequestError(message, response=httpx.Response(400, request=req), body=None)


def test_refused_search_logs_groq_reason(monkeypatch, caplog):
    use_fake_client(monkeypatch, bad_request("browser_search is not supported with this model (key gsk_abc123)"))
    with caplog.at_level(logging.WARNING, logger="agentverse.llm"), pytest.raises(llm.LLMError) as err:
        asyncio.run(llm.search([{"role": "user", "content": "hi"}]))
    # the player gets OUR sentence about this error, never Groq's wording
    assert str(err.value) == "Web search is not available on the current AI model, so the Researcher cannot look things up."
    assert "browser_search" not in str(err.value) and "gsk_abc123" not in str(err.value)
    line = caplog.records[-1].getMessage()
    assert "web search failed" in line and "status=400" in line
    assert "browser_search is not supported" in line
    assert "gsk_abc123" not in line  # nothing that looks like a key reaches the log


def test_rate_limit_is_not_logged_as_an_error(monkeypatch, caplog):
    req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
    limited = groq.RateLimitError("slow down", response=httpx.Response(429, request=req, headers={"retry-after": "7"}), body=None)
    use_fake_client(monkeypatch, limited)
    with caplog.at_level(logging.WARNING, logger="agentverse.llm"), pytest.raises(llm.RateLimited):
        asyncio.run(llm.complete([{"role": "user", "content": "hi"}]))
    assert not caplog.records  # waits are normal and already visible in the HTTP log


def test_cut_off_reply_is_logged(monkeypatch, caplog):
    res = SimpleNamespace(
        choices=[SimpleNamespace(finish_reason="length", message=SimpleNamespace(content="# Short"))],
        usage=SimpleNamespace(total_tokens=2000, completion_tokens=1800),
    )
    use_fake_client(monkeypatch, res)
    with caplog.at_level(logging.WARNING, logger="agentverse.llm"):
        text, _ = asyncio.run(llm.complete([{"role": "user", "content": "hi"}], max_tokens=1800))
    assert text == "# Short"  # the answer still goes through
    line = caplog.records[-1].getMessage()
    assert "chat reply was cut off at max_tokens=1800" in line and "answer chars=7" in line


@pytest.mark.parametrize("status, text, expected", [
    (401, "Invalid API Key", "Groq rejected the API key"),
    (404, "The model `x` does not exist", "no longer available"),
    (413, "Request too large for model", "too big for the AI"),
    (503, "Service unavailable", "problem on its side"),
    (400, "something nobody planned for gsk_secret99", "Something went wrong while talking to the AI"),
])
def test_each_groq_error_gets_our_own_message(monkeypatch, status, text, expected):
    req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
    err = groq.APIStatusError(text, response=httpx.Response(status, request=req), body=None)
    use_fake_client(monkeypatch, err)
    with pytest.raises(llm.LLMError) as out:
        asyncio.run(llm.complete([{"role": "user", "content": "hi"}]))
    assert expected in str(out.value)
    assert text.lower() not in str(out.value).lower()  # Groq's own wording is not repeated
    assert "gsk_" not in str(out.value)


def test_a_dropped_connection_gets_our_own_message(monkeypatch):
    req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
    use_fake_client(monkeypatch, groq.APIConnectionError(request=req))
    with pytest.raises(llm.LLMError) as out:
        asyncio.run(llm.complete([{"role": "user", "content": "hi"}]))
    assert "timed out" in str(out.value)
