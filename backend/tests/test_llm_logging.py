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
    assert str(err.value) == "Can't reach the AI right now. Try again soon."  # the player's message is unchanged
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
