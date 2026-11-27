# syntax=docker/dockerfile:1.7
#
# One image for the API and the worker. It is built on the official Hermes image, which
# already contains Python 3.14, the Hermes environment (/opt/hermes/.venv) and Node 26.
# The digest pins Hermes v0.23.4 (commit 8fc0374); see docs/DESIGN.md §5.6.
ARG HERMES_IMAGE=nousresearch/hermes-agent:v0.23.4@sha256:ef0650d523ee1b5ab32c779acabc446d9936869a9932591553688a62bcf0c42f

FROM ${HERMES_IMAGE} AS base
# The Hermes image starts its own gateway by default; this image runs our processes instead.
ENTRYPOINT []
ENV CI=true \
    HERMES_SOURCE_DIR=/opt/hermes
# The Hermes image points npm's global prefix elsewhere; install pnpm onto the system PATH.
RUN npm install --global --prefix /usr/local pnpm@11.21.0 && pnpm --version
WORKDIR /app

# Dependencies only, so source edits do not invalidate the install layer.
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
RUN --mount=type=cache,id=agent-evals-pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# Full source with built workspace packages; used to run tests that need Hermes.
FROM deps AS dev
COPY . .
RUN pnpm build:packages
ENV AGENT_EVALS_RUNNER=/app/runner/hermes_runner.py
CMD ["pnpm", "--filter", "@agent-evals/api", "test:contract"]
