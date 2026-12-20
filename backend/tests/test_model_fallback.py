"""When one Groq model is rate limited, the same request goes to the next model."""
import asyncio
from dataclasses import replace
from types import SimpleNamespace

import groq
import httpx
import pytest

from app import llm
from app.config import settings

MAIN, BACKUP, SMALL = "openai/gpt-oss-120b", "llama-3.3-70b-versatile", "llama-3.1-8b-instant"
URL = "https://api.groq.com/openai/v1/chat/completions"


def limited(wait="7"):
    req = httpx.Request("POST", URL)
    return groq.RateLimitError("slow down", response=httpx.Response(429, request=req, headers={"retry-after": wait}), body=None)


def gone():
    req = httpx.Request("POST", URL)
    return groq.NotFoundError("The model `x` does not exist", response=httpx.Response(404, request=req), body=None)


def answer(text="ok"):
    return SimpleNamespace(
        choices=[SimpleNamespace(finish_reason="stop", message=SimpleNamespace(content=text, tool_calls=None))],
        usage=SimpleNamespace(total_tokens=10, completion_tokens=5),
    )


class Fake:
    """Groq stand-in: `replies` maps a model to what it does (an exception or an answer)."""

    def __init__(self, replies):
        self.replies, self.asked = replies, []

    async def create(self, **kwargs):
        self.asked.append(kwargs["model"])
        reply = self.replies.get(kwargs["model"], answer(kwargs["model"]))
        if isinstance(reply, Exception):
            raise reply
        return reply


@pytest.fixture()
def fake(monkeypatch):
    # settings is frozen: give llm its own copy with a known list of models
    monkeypatch.setattr(llm, "settings", replace(settings, groq_api_key="test", groq_model=MAIN,
                                                 groq_fallbacks=("openai/gpt-oss-20b", BACKUP, SMALL)))

    def use(replies):
        f = Fake(replies)
        monkeypatch.setattr(llm, "_get_client", lambda: SimpleNamespace(chat=SimpleNamespace(completions=f)))
        return f
    return use


def ask():
    async def go():
        text, _ = await llm.complete([{"role": "user", "content": "hi"}])
        return text, llm.model_used()
    return asyncio.run(go())


def test_rate_limited_model_hands_the_request_to_the_next(fake):
    f = fake({MAIN: limited(), "openai/gpt-oss-20b": limited()})
    text, used = ask()
    assert (text, used) == (BACKUP, BACKUP)
    assert f.asked == [MAIN, "openai/gpt-oss-20b", BACKUP]


def test_a_resting_model_is_skipped_until_its_wait_is_over(fake):
    f = fake({MAIN: limited("60")})
    ask()
    f.asked.clear()
    assert ask()[1] == "openai/gpt-oss-20b"
    assert f.asked == ["openai/gpt-oss-20b"]  # the main model is not asked again while it rests


def test_main_model_is_used_again_after_its_rest(fake, monkeypatch):
    fake({MAIN: limited("5")})
    ask()
    llm._resting[MAIN] = 0  # pretend the wait is over
    fake({})
    assert ask()[1] == MAIN


def test_when_every_model_is_limited_the_shortest_wait_is_reported(fake):
    fake({MAIN: limited("40"), "openai/gpt-oss-20b": limited("12"), BACKUP: limited("25"), SMALL: limited("30")})
    with pytest.raises(llm.RateLimited) as err:
        ask()
    assert err.value.wait == 12


def test_a_model_groq_no_longer_offers_is_skipped(fake):
    f = fake({MAIN: gone()})
    assert ask()[1] == "openai/gpt-oss-20b"
    f.asked.clear()
    ask()
    assert MAIN not in f.asked  # remembered as gone


def test_web_search_only_switches_between_models_that_can_search(fake):
    res = SimpleNamespace(
        choices=[SimpleNamespace(finish_reason="stop", message=SimpleNamespace(content="found it", executed_tools=[]))],
        usage=SimpleNamespace(total_tokens=10, completion_tokens=5),
    )
    f = fake({MAIN: limited(), "openai/gpt-oss-20b": res})
    asyncio.run(llm.search([{"role": "user", "content": "hi"}]))
    assert f.asked == [MAIN, "openai/gpt-oss-20b"]
    fake({MAIN: limited(), "openai/gpt-oss-20b": limited("9")})
    with pytest.raises(llm.RateLimited):  # llama models cannot search, so they are not tried
        asyncio.run(llm.search([{"role": "user", "content": "hi"}]))


def test_other_errors_do_not_switch_models(fake):
    req = httpx.Request("POST", URL)
    f = fake({MAIN: groq.AuthenticationError("bad key", response=httpx.Response(401, request=req), body=None)})
    with pytest.raises(llm.LLMError) as err:
        ask()
    assert not isinstance(err.value, llm.RateLimited)
    assert f.asked == [MAIN]
