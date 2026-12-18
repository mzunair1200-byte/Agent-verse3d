"""Real tools the agents can call during a run.

Simple version: a language model is bad at arithmetic, so the Analyst gets a calculator.
The model writes a maths expression such as "(1.8 - 1.2) / 1.2 * 100", we work it out
here and send the exact answer back. That is "tool calling": the model decides WHEN it
needs the tool and WHAT to ask; our code does the actual work.

The calculator is safe on purpose: it never runs Python code. It reads the expression
into a syntax tree (Python's `ast` module) and only accepts numbers, + - * / // % **,
brackets and a short list of maths functions. Anything else (names, attributes,
imports, strings...) is refused before anything is evaluated.
"""
import ast
import math
import operator

MAX_LENGTH = 200  # characters in one expression
MAX_POWER = 100  # biggest exponent allowed in a ** b (stops 9**9**9 from freezing the server)
MAX_RESULT = 1e30


class ToolError(Exception):
    """The tool could not do it. `str(e)` is shown to the model (and in the game) as the result."""


def pct_change(old: float, new: float) -> float:
    """Percentage change from old to new: pct_change(80, 100) = 25."""
    if old == 0:
        raise ToolError("pct_change: the old value is 0, so there is no percentage change")
    return (new - old) / abs(old) * 100


def cagr(start: float, end: float, years: float) -> float:
    """Compound annual growth rate in %: cagr(100, 200, 5) = 14.87."""
    if start <= 0 or end < 0 or years <= 0:
        raise ToolError("cagr needs start > 0, end >= 0 and years > 0")
    return ((end / start) ** (1 / years) - 1) * 100


FUNCTIONS = {
    "abs": abs, "round": round, "min": min, "max": max,
    "sqrt": math.sqrt, "log": math.log, "log10": math.log10, "exp": math.exp,
    "pct_change": pct_change, "cagr": cagr,
}
OPERATORS = {
    ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv, ast.Mod: operator.mod, ast.Pow: operator.pow,
}


def calculate(expression: str) -> str:
    """Work out `expression` and return the answer as text (rounded to 6 significant digits)."""
    expression = (expression or "").strip().replace("^", "**")
    if not expression:
        raise ToolError("empty expression")
    if len(expression) > MAX_LENGTH:
        raise ToolError(f"expression too long (max {MAX_LENGTH} characters)")
    try:
        tree = ast.parse(expression, mode="eval")
    except SyntaxError:
        raise ToolError(f"not a valid expression: {expression}") from None
    try:
        value = _eval(tree.body)
    except ZeroDivisionError:
        raise ToolError("division by zero") from None
    except (OverflowError, ValueError) as e:
        raise ToolError(f"maths error: {e}") from None
    if isinstance(value, complex) or not math.isfinite(value) or abs(value) > MAX_RESULT:
        raise ToolError("the result is not a usable number")
    return f"{value:.6g}" if isinstance(value, float) else str(value)


def _eval(node: ast.AST):
    """Evaluate one node of the syntax tree, refusing anything that is not plain maths."""
    if isinstance(node, ast.Constant) and type(node.value) in (int, float):
        return node.value
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.UAdd)):
        v = _eval(node.operand)
        return -v if isinstance(node.op, ast.USub) else v
    if isinstance(node, ast.BinOp) and type(node.op) in OPERATORS:
        left, right = _eval(node.left), _eval(node.right)
        if isinstance(node.op, ast.Pow) and abs(right) > MAX_POWER:
            raise ToolError(f"exponent too big (max {MAX_POWER})")
        return OPERATORS[type(node.op)](left, right)
    if (
        isinstance(node, ast.Call)
        and isinstance(node.func, ast.Name)
        and node.func.id in FUNCTIONS
        and not node.keywords
        and len(node.args) <= 4
    ):
        return FUNCTIONS[node.func.id](*[_eval(a) for a in node.args])
    raise ToolError("only numbers, + - * / // % ** ( ) and these functions are allowed: " + ", ".join(FUNCTIONS))


# The tool as the language model sees it (OpenAI / Groq "function" tool format).
CALCULATOR_TOOL = {
    "type": "function",
    "function": {
        "name": "calculator",
        "description": (
            "Exact arithmetic. Use it for every calculation: growth, percentages, differences, averages, "
            "ratios. Functions: pct_change(old, new) gives % change, cagr(start, end, years) gives yearly "
            "growth in %, plus abs, round, min, max, sqrt, log, log10, exp."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "expression": {
                    "type": "string",
                    "description": "Write numbers without thousands commas. e.g. pct_change(1.2, 1.8) or (450 - 380) / 380 * 100",
                },
            },
            "required": ["expression"],
        },
    },
}
