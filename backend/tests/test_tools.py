"""The Analyst's calculator: exact answers, and nothing but arithmetic gets through."""
import pytest

from app.tools import ToolError, calculate


@pytest.mark.parametrize("expr, answer", [
    ("2 + 3 * 4", "14"),
    ("(1.8 - 1.2) / 1.2 * 100", "50"),
    ("pct_change(80, 100)", "25"),
    ("cagr(100, 200, 5)", "14.8698"),
    ("2^10", "1024"),  # ^ is read as a power, like on a calculator
    ("round(sqrt(2), 3)", "1.414"),
    ("-max(3, 7) + abs(-2)", "-5"),
])
def test_calculates(expr, answer):
    assert calculate(expr) == answer


@pytest.mark.parametrize("expr", [
    "__import__('os').system('ls')",
    "open('x')",
    "(1).__class__",
    "a + 1",
    "'text' * 3",
    "9 ** 9 ** 9",
    "1 / 0",
    "pct_change(0, 5)",
    "x" * 300,
    "",
])
def test_refuses_anything_else(expr):
    with pytest.raises(ToolError):
        calculate(expr)
