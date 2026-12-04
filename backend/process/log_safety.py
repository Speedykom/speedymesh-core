"""Caps and redaction for task logs an assistant may read (SPEED-1996, RFC 0016).

Best effort: it hides tokens, passwords, connection strings and e-mail addresses. It
cannot promise that a data row a pipeline printed is caught, which is why the tools
read a tail only, cap the size, and the answer is marked untrusted by the MCP server.
"""

import re

DIAGNOSIS_MAX_BYTES = 8 * 1024
DIAGNOSIS_MAX_LINES = 40
LOGS_DEFAULT_LINES = 100
LOGS_MAX_LINES = 200
LOGS_MAX_BYTES = 16 * 1024
REDACTED = "[redacted]"

_PATTERNS = (
    (re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._~+/=-]{8,}"), "Bearer " + REDACTED),
    (re.compile(r"(?i)\bBasic\s+[A-Za-z0-9+/=]{8,}"), "Basic " + REDACTED),
    # scheme://user:password@host
    (re.compile(r"([A-Za-z][A-Za-z0-9+.-]*://)[^\s/@:]+:[^\s/@]+@"), r"\1" + REDACTED + "@"),
    # key=value, key: value, "key": "value", PGPASSWORD=value, db_password=value; the key may
    # carry a prefix or suffix and a closing quote before the separator. The affixes are
    # bounded so a long run of word characters cannot make the match quadratic.
    (
        re.compile(
            r"(?i)([\w.-]{0,40}(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|authorization)[\w.-]{0,40}[\"']?\s*[=:]\s*)"
            r"(\"(?:[^\"\\]|\\.)*\"|'(?:[^'\\]|\\.)*'|[^\s,;&]+)"
        ),
        r"\1" + REDACTED,
    ),
    # JWT
    (re.compile(r"\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*"), REDACTED),
    # e-mail addresses
    (re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"), REDACTED),
    # long opaque secrets (hex / base64 of 32+ chars)
    (re.compile(r"\b[A-Za-z0-9+/_-]{40,}={0,2}"), REDACTED),
)
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def redact(text: str) -> str:
    text = _CONTROL.sub("", text)
    for pattern, replacement in _PATTERNS:
        text = pattern.sub(replacement, text)
    return text


def tail(text: str, max_lines: int, max_bytes: int) -> tuple[str, bool]:
    """The last ``max_lines`` lines, at most ``max_bytes`` bytes, and whether anything was cut."""
    lines = text.splitlines()
    cut = len(lines) > max_lines
    lines = lines[-max_lines:]
    out = "\n".join(lines)
    raw = out.encode("utf-8", "ignore")
    if len(raw) > max_bytes:
        out = raw[-max_bytes:].decode("utf-8", "ignore")
        cut = True
    return out, cut


def safe_tail(text: str, max_lines: int, max_bytes: int) -> tuple[str, bool]:
    """Redact first, then cut, so a secret split by the cut cannot survive half-hidden."""
    return tail(redact(text), max_lines, max_bytes)


def error_excerpt(text: str) -> tuple[str, bool]:
    """The diagnosis excerpt of a failed task: its last lines, within the 8 KB and 40 line caps."""
    return safe_tail(text, DIAGNOSIS_MAX_LINES, DIAGNOSIS_MAX_BYTES)
