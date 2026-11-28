# Writing tasks and suites

A suite is a folder of tasks that share a scenario. A task is a prompt, the files the agent starts with, and the checks that score what it leaves behind. Everything is plain files, reviewed like code. The schemas are in `packages/contracts/src/definitions.ts`, and the platform rejects files that do not match them.

```
suites/<suite-id>/
  suite.yaml
  tasks/<task-id>/
    task.yaml
    fixtures/     files copied into the agent's workspace before it starts
    checks/       check scripts, copied in only after the agent has stopped
    solution/     the result a correct agent would leave, overlaid on the fixtures
```

## suite.yaml

```yaml
id: agency-memory
name: Agency client memory
description: Work for one client business that needs facts the agent should remember.
defaults:
  maxTurns: 20 # per task unless the task overrides it
  timeoutSeconds: 300 # wall-clock safety net; the turn limit is the real constraint
scenario:
  memory: # MEMORY.md entries; loaded only when a config turns memory on
    - 'Bloom & Co Salon (client code BLM) is in Denver; all times are America/Denver.'
  userProfile: [] # USER.md entries
```

Hermes caps memory at 2,200 characters for `memory` and 1,375 for `userProfile`, counted over all entries joined. Keep the scenario inside those limits.

## task.yaml

```yaml
id: dedupe-contacts
title: De-duplicate a contacts export
tags: [data] # skill-sensitive and memory-sensitive mark targeted tasks
prompt: |
  contacts.csv in your working directory is an export from two systems...
limits:
  maxTurns: 15
checks:
  - id: output-correct
    type: command
    run: node checks/contacts.ts
    description: contacts_clean.csv has exactly the unique contacts, normalised
  - id: header-kept
    type: file-regex
    path: contacts_clean.csv
    pattern: '^first_name,last_name,email,phone'
    weight: 0.5
    required: false
referenceAnswer: 'Wrote contacts_clean.csv with 18 unique contacts.'
notes: Duplicates differ by case, whitespace and phone formatting.
```

A task **passes** when every check with `required: true` passes; `required` defaults to true. Its **score** is the weighted mean of all check scores, so partial progress is visible even when a task fails. The pass rate decides experiment verdicts.

### Check types

| Type          | Passes when                                                                                                                     | Fields                                                                                                |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `command`     | The script exits 0. It may print one JSON line `{"score": 0.5, "details": "..."}` to give partial credit and explain the result | `run`, `timeoutSeconds`                                                                               |
| `answer`      | The final reply matches                                                                                                         | `match` (`equals`, `contains`, `regex`, `number`, `json`), `expected`, `tolerance`, `caseInsensitive` |
| `file-exists` | The file exists in the workspace                                                                                                | `path`                                                                                                |
| `file-regex`  | The pattern matches the file, or does not when `negate: true`                                                                   | `path`, `pattern`, `flags`, `negate`                                                                  |
| `file-json`   | The file parses and deep-equals `expected`; numbers within `tolerance`                                                          | `path`, `expected`, `tolerance`                                                                       |
| `unchanged`   | The files are byte-identical to the fixtures                                                                                    | `paths`                                                                                               |
| `trajectory`  | The trace obeys the rules                                                                                                       | `forbid` and `require` (lists of `{tool, arg, pattern}`), `maxToolCalls`, `workspaceOnly`             |

Prefer `command` checks for anything with structure: they can give partial credit, and their `details` line is what the run inspector shows when a run fails.

### Check scripts

- Written in TypeScript and run as `node checks/<name>.ts`. Node strips the types itself, so use only erasable syntax: no `enum`, no `namespace`, no constructor parameter properties.
- They run with the agent's workspace as the working directory, so read files relative to it.
- Only Node built-ins: `node:fs`, `node:path`, `node:assert`, `node:test`. No npm packages and no network.
- Deterministic. Print one JSON line with `score` (0 to 1) and `details` (what was wrong, in plain words), then exit 0 for a pass or 1 for a fail.
- Be strict about what the task asked for and lenient about what it did not. For example, accept any column order if the prompt did not specify one.

### Reference solution and self-test

`solution/` holds the files a correct agent would leave. Its layout mirrors the workspace, and it is overlaid on `fixtures/`. `referenceAnswer` is the final reply a correct agent might give; tasks with `answer` checks need one.

The self-test (`pnpm test:suites`) runs, for every task:

- every check against fixtures plus solution; all must pass;
- the required checks against the fixtures alone; at least one must fail.

A check that cannot tell the two apart is broken. The self-test needs no model and costs nothing.

## Writing good tasks

- **Objective first.** If a check needs judgement, rewrite the task so the result can be checked.
- **Calibrated.** A task that every configuration passes, or every configuration fails, tells us nothing. Aim for a mix: some a small model usually gets, some it usually misses.
- **Self-contained.** Everything the agent needs is in the prompt, the fixtures, the skill or the memory. No network.
- **Honest prompts.** State the deliverable precisely: file name, format, fields. Do not hide requirements the checks enforce, unless the task deliberately tests whether the agent applies a skill or remembered facts. In that case the prompt names the source ("follow the agency playbook", "use what you know about the client") without restating it.
- **Fictional data.** Invented businesses, people, phone numbers in reserved ranges (555-01xx), and `example.com` or `.test` email domains. No real brands.
