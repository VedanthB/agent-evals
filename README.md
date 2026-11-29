# Agent Evals for Hermes Agent

Compare two Hermes Agent setups on the same tasks and inspect the evidence behind the result. The application uses Vue 3 and TypeScript, a NestJS API and worker, and PostgreSQL.

[Read the design document](docs/DESIGN.md) for the architecture diagrams, decisions, known limits, operating costs, and the recorded experiment.

## Run it

```bash
docker compose up --build
```

Open [http://localhost:8080](http://localhost:8080/). Docker with Compose is required. Allow roughly 6 GB of disk space and 4 GB of memory for Docker. The first build pulls the pinned Hermes image. The stack includes four recorded paid experiments, so you can read reports, checks, traces, and output files without a provider key.

## Review the example

1. On **Overview**, open the **Memory** report.
2. Read the paired pass-rate difference and 95% interval, then open the **Matched trial** for the booking task.
3. Open the baseline's failed check, then follow the link to the candidate and inspect its `assignments.csv`.
4. Open **Tasks**, **Agents**, and **Plan experiment** to see the definitions, settings, and launch estimate that produced this comparison.

For a fresh paid run, copy [.env.example](.env.example) to `.env` and configure the intended provider. Review the estimate before starting an experiment. The offline tests use the same worker pipeline with a scripted model.

## Verify locally

```bash
pnpm install --frozen-lockfile
pnpm verify
```

The [verification section](docs/DESIGN.md#14-testing) describes the Postgres, Hermes contract, and browser checks. The recorded bundles are in [results/](results/). The working-system video is shared separately.

## Development disclosure

I used Claude Code for most of the implementation and Codex for the final audit. I verified the behaviour in the running app and in tests.
