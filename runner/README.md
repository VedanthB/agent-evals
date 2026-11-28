# Hermes runner

`hermes_runner.py` runs one attempt of one task with Hermes Agent and streams what happens.
The worker starts it once per run attempt, inside the app image, as the run's sandbox user.

## Protocol

| Channel        | Content                                                                           |
| -------------- | --------------------------------------------------------------------------------- |
| stdin          | One JSON run spec, `RunSpecSchema` in `packages/contracts/src/runner-protocol.ts` |
| fd 3           | Events, one JSON object per line, `RunnerEventSchema` in the same file            |
| stdout, stderr | Hermes's own output; the worker stores it as the run log                          |

The worker prepares the environment first:

- `HERMES_HOME` is a fresh Hermes home holding `config.yaml`, skills and memory (`apps/api/src/runner/hermes-home.ts`).
- The working directory and `TERMINAL_CWD` are the run's workspace.

Exit codes:

| Code | Meaning                                                 |
| ---- | ------------------------------------------------------- |
| 0    | `run.finished` was emitted, whatever the agent achieved |
| 2    | Bad spec or environment                                 |
| 3    | The runner itself failed, after emitting `runner.error` |

`python hermes_runner.py --describe` prints the installed Hermes version and its toolsets.

## Hermes internals this depends on

The runner uses Hermes as a library (`AIAgent`). These parts are not a published API, so recheck them on every Hermes upgrade. The contract test in `apps/api/test/contract/` exercises all of them.

| Internal                                                                                                                                                                 | Where (Hermes v0.23.4, commit 8fc0374)               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| `AIAgent(...)` keyword arguments used here                                                                                                                               | `run_agent.py`, forwarded to `agent/agent_init.py`   |
| `run_conversation()` result keys: `final_response`, `completed`, `failed`, `interrupted`, `turn_exit_reason`, `error`, `failure_reason`, `failure_retryable`, `messages` | `agent/turn_finalizer.py`                            |
| `tool_start_callback(call_id, name, args)`, `tool_complete_callback(call_id, name, args, result)`                                                                        | `agent/tool_executor.py`                             |
| `step_callback(api_call_count, previous_round)`, fired at the start of each iteration                                                                                    | `agent/turn_iteration_prep.py`                       |
| `reasoning_callback(text)`                                                                                                                                               | `agent/stream_delivery.py`                           |
| `session_*` usage and cost counters on the agent                                                                                                                         | `agent/agent_init.py` (`_USAGE_STATE`)               |
| `_cached_system_prompt`, set before the first model call                                                                                                                 | `agent/conversation_loop.py`                         |
| `interrupt(message, hard_cancel=True)`                                                                                                                                   | `agent/interrupt_control.py`                         |
| `TOOLSETS` mapping of toolset names to tools                                                                                                                             | `toolsets.py`                                        |
| `HERMES_SINGLE_QUERY_SESSION=1`, which makes approvals deny dangerous commands                                                                                           | `tools/approval_context.py`                          |
| Memory files `memories/MEMORY.md` and `USER.md`, entries separated by `\n§\n`                                                                                            | `tools/memory_tool.py`, `tools/memory_tool_store.py` |
| Skills at `skills/<category>/<name>/SKILL.md`                                                                                                                            | `agent/system_prompt.py`                             |
| `install-stamp.json` with `displayVersion` and `commit`                                                                                                                  | `/opt/hermes` in the image                           |

## Development

Lint with `uvx ruff check runner/` and `uvx ruff format --check runner/` (configuration in `ruff.toml`).
