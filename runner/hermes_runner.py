#!/usr/bin/env python3
"""Run one Hermes Agent task headlessly and stream what happens as JSON lines.

The worker starts one process per run attempt:

* stdin  - one JSON run spec (see ``packages/contracts/src/runner-protocol.ts``)
* fd 3   - events, one JSON object per line
* stdout / stderr - left to Hermes; the worker keeps them as the run log

The worker prepares the environment before starting this script: ``HERMES_HOME`` points
at a fresh, throwaway Hermes home (config, skills, memories), the working directory is
the run's workspace, and ``TERMINAL_CWD`` matches it. ``--describe`` prints the installed
Hermes version and its toolsets instead of running anything.

Exit codes: 0 when ``run.finished`` was emitted, 2 for a bad spec or environment,
3 for an unexpected runner failure (after emitting ``runner.error``).
"""

from __future__ import annotations

import hashlib
import json
import os
import sys
import threading
import time
import traceback
from pathlib import Path
from typing import Any, TextIO

PROTOCOL_VERSION = 1
EVENT_FD = 3
# Tool output and message content above this size is cut; the cut size is reported.
MAX_TEXT_BYTES = 64 * 1024
HERMES_SOURCE_DIR = Path(os.environ.get("HERMES_SOURCE_DIR", "/opt/hermes"))


class EventWriter:
    """Writes numbered events to fd 3. Thread-safe: Hermes may run tools in parallel."""

    def __init__(self, stream: TextIO) -> None:
        self._stream = stream
        self._lock = threading.Lock()
        self._seq = 0

    def emit(self, event_type: str, **payload: Any) -> None:
        with self._lock:
            self._seq += 1
            record = {"seq": self._seq, "ts": int(time.time() * 1000), "type": event_type, **payload}
            self._stream.write(json.dumps(record, default=str, ensure_ascii=False) + "\n")
            self._stream.flush()


def truncate(text: str) -> tuple[str, int]:
    """Cap ``text`` at ``MAX_TEXT_BYTES`` of UTF-8; return the kept text and the bytes dropped."""
    encoded = text.encode("utf-8")
    if len(encoded) <= MAX_TEXT_BYTES:
        return text, 0
    kept = encoded[:MAX_TEXT_BYTES].decode("utf-8", errors="ignore")
    return kept, len(encoded) - len(kept.encode("utf-8"))


def hermes_identity() -> dict[str, str]:
    """Version and commit of the installed Hermes, from the image's install stamp."""
    try:
        stamp = json.loads((HERMES_SOURCE_DIR / "install-stamp.json").read_text("utf-8"))
        return {"version": str(stamp.get("displayVersion", "unknown")), "commit": str(stamp.get("commit", "unknown"))}
    except OSError, ValueError:
        return {"version": "unknown", "commit": "unknown"}


def usage_snapshot(agent: Any) -> dict[str, Any]:
    """Cumulative usage counters Hermes keeps on the agent (agent/agent_init.py ``_USAGE_STATE``)."""

    def count(name: str) -> int:
        return int(getattr(agent, f"session_{name}", 0) or 0)

    cost = getattr(agent, "session_estimated_cost_usd", None)
    return {
        "apiCalls": count("api_calls"),
        "inputTokens": count("input_tokens"),
        "outputTokens": count("output_tokens"),
        "cacheReadTokens": count("cache_read_tokens"),
        "cacheWriteTokens": count("cache_write_tokens"),
        "reasoningTokens": count("reasoning_tokens"),
        "totalTokens": count("total_tokens"),
        "costUsd": float(cost) if cost is not None else None,
        "costStatus": str(getattr(agent, "session_cost_status", "unknown") or "unknown"),
        "costSource": str(getattr(agent, "session_cost_source", "none") or "none"),
    }


def check_treatment(system_prompt: str, treatment: dict[str, Any]) -> dict[str, Any]:
    """Confirm the thing under test reached the model: skills indexed, memory present and unblocked."""
    skills = {name: name in system_prompt for name in treatment.get("skills", [])}
    snippets = treatment.get("memorySnippets", [])
    found = sum(1 for snippet in snippets if snippet in system_prompt)
    blocked = system_prompt.count("[BLOCKED") if snippets else 0
    ok = all(skills.values()) and found == len(snippets) and blocked == 0
    return {
        "ok": ok,
        "skills": skills,
        "memory": {"expected": len(snippets), "found": found, "blockedEntries": blocked},
    }


def bounded_messages(messages: Any) -> list[dict[str, Any]]:
    """The raw message list with oversized string contents cut, so one event stays bounded."""
    bounded: list[dict[str, Any]] = []
    for message in messages if isinstance(messages, list) else []:
        if not isinstance(message, dict):
            continue
        copy = dict(message)
        content = copy.get("content")
        if isinstance(content, str):
            copy["content"], dropped = truncate(content)
            if dropped:
                copy["truncatedBytes"] = dropped
        bounded.append(copy)
    return bounded


def describe() -> int:
    """Print the installed Hermes identity and its toolsets as JSON on stdout."""
    sys.path.insert(0, str(HERMES_SOURCE_DIR))
    import toolsets  # noqa: PLC0415 - Hermes is importable only after the path insert

    available = {name: sorted(spec.get("tools", [])) for name, spec in sorted(toolsets.TOOLSETS.items())}
    print(
        json.dumps(
            {
                "protocolVersion": PROTOCOL_VERSION,
                "hermes": hermes_identity(),
                "python": sys.version.split()[0],
                "toolsets": available,
            }
        )
    )
    return 0


def run(events: EventWriter, spec: dict[str, Any]) -> int:
    """Build the agent from ``spec``, run the task once and emit the trace."""
    sys.path.insert(0, str(HERMES_SOURCE_DIR))
    import hermes_bootstrap  # noqa: F401, PLC0415 - must precede other Hermes imports
    from run_agent import AIAgent  # noqa: PLC0415

    events.emit("run.started", hermes=hermes_identity(), pid=os.getpid())

    reasoning_parts: list[str] = []
    reasoning_lock = threading.Lock()
    treatment = spec["treatment"]
    state: dict[str, Any] = {"treatment": None}

    def flush_reasoning() -> None:
        with reasoning_lock:
            text = "".join(reasoning_parts)
            reasoning_parts.clear()
        if text.strip():
            events.emit("reasoning", text=truncate(text)[0])

    def on_reasoning(text: Any) -> None:
        if isinstance(text, str):
            with reasoning_lock:
                reasoning_parts.append(text)

    def on_tool_start(call_id: Any, name: Any, args: Any) -> None:
        flush_reasoning()
        events.emit("tool.started", callId=str(call_id), name=str(name), args=args)

    def on_tool_complete(call_id: Any, name: Any, _args: Any, result: Any) -> None:
        text, dropped = truncate(result if isinstance(result, str) else json.dumps(result, default=str))
        events.emit("tool.finished", callId=str(call_id), name=str(name), result=text, truncatedBytes=dropped)

    def on_step(api_call_count: int, _previous_round: Any) -> None:
        flush_reasoning()
        if api_call_count > 1:
            events.emit("model.call", usage=usage_snapshot(agent))
        if state["treatment"] is None:
            prompt = getattr(agent, "_cached_system_prompt", None)
            if isinstance(prompt, str) and prompt:
                state["treatment"] = check_treatment(prompt, treatment)
                events.emit("treatment.checked", check=state["treatment"])
                if not state["treatment"]["ok"]:
                    # Stop before spending more tokens on a run that cannot count.
                    agent.interrupt("treatment not loaded", hard_cancel=True)

    model = spec["model"]
    persistence = None
    try:
        from persistence_assembly import open_persistence, profile_scope  # noqa: PLC0415

        persistence = open_persistence(profile_scope(), eager=True)
    except Exception:  # noqa: BLE001 - Hermes runs without a store; the turn may report it
        persistence = None

    agent = AIAgent(
        model=model["id"],
        # "anthropic" selects Hermes's native Messages API client; without a provider Hermes
        # infers one from the URL (OpenRouter, or the mock's OpenAI-style endpoint).
        provider=model.get("provider"),
        base_url=model["baseUrl"],
        api_key=model["apiKey"],
        reasoning_config=model.get("reasoning"),
        providers_order=model.get("providersOrder"),
        providers_allowed=model.get("providersAllowed"),
        enabled_toolsets=list(spec["toolsets"]),
        max_iterations=int(spec["maxIterations"]),
        skip_memory=not spec["memoryEnabled"],
        skip_context_files=True,
        skip_background_review=True,
        quiet_mode=True,
        platform="batch",
        session_id=f"{spec['runId']}-a{spec['attempt']}",
        persistence=persistence,
        cwd=os.getcwd(),
        tool_start_callback=on_tool_start,
        tool_complete_callback=on_tool_complete,
        step_callback=on_step,
        reasoning_callback=on_reasoning,
    )
    agent.suppress_status_output = True

    try:
        result = agent.run_conversation(spec["prompt"], task_id=spec["runId"])
    finally:
        flush_reasoning()

    system_prompt = getattr(agent, "_cached_system_prompt", None) or ""
    if state["treatment"] is None:
        state["treatment"] = check_treatment(system_prompt, treatment)
        events.emit("treatment.checked", check=state["treatment"])

    events.emit(
        "run.finished",
        result={
            "finalResponse": result.get("final_response"),
            "completed": bool(result.get("completed")),
            "failed": bool(result.get("failed")),
            "interrupted": bool(result.get("interrupted")),
            "exitReason": result.get("turn_exit_reason") and str(result.get("turn_exit_reason")),
            "error": result.get("error") and str(result.get("error")),
            "failureReason": result.get("failure_reason") and str(result.get("failure_reason")),
            "failureRetryable": result.get("failure_retryable"),
            "model": result.get("model"),
            "provider": result.get("provider"),
            "usage": usage_snapshot(agent),
            "systemPromptSha256": hashlib.sha256(system_prompt.encode("utf-8")).hexdigest() if system_prompt else None,
            "messages": bounded_messages(result.get("messages")),
        },
    )
    try:
        agent.close()
    except Exception:  # noqa: BLE001 - cleanup must not turn a finished run into a failure
        pass
    return 0


def load_spec(events: EventWriter) -> dict[str, Any] | None:
    """Read and sanity-check the run spec; report problems as ``runner.error`` and return None."""
    try:
        spec = json.loads(sys.stdin.read())
    except ValueError as error:
        events.emit("runner.error", message="run spec is not valid JSON", detail=str(error))
        return None
    if not isinstance(spec, dict) or spec.get("protocolVersion") != PROTOCOL_VERSION:
        events.emit("runner.error", message="unsupported run spec protocol version", detail=None)
        return None
    if not os.environ.get("HERMES_HOME"):
        events.emit("runner.error", message="HERMES_HOME is not set", detail=None)
        return None
    return spec


def main(argv: list[str]) -> int:
    if "--describe" in argv:
        return describe()

    try:
        events = EventWriter(os.fdopen(EVENT_FD, "w", encoding="utf-8", buffering=1))
    except OSError:
        print("hermes_runner: file descriptor 3 must be open for events", file=sys.stderr)
        return 2

    spec = load_spec(events)
    if spec is None:
        return 2

    # Unattended runs deny dangerous commands; never let an inherited flag approve them.
    os.environ["HERMES_SINGLE_QUERY_SESSION"] = "1"
    os.environ.pop("HERMES_YOLO_MODE", None)
    os.environ.setdefault("TERMINAL_CWD", os.getcwd())

    try:
        return run(events, spec)
    except Exception as error:  # noqa: BLE001 - reported as an event, then a distinct exit code
        events.emit("runner.error", message=f"{type(error).__name__}: {error}", detail=traceback.format_exc())
        return 3


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
