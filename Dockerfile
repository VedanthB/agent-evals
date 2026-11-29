# syntax=docker/dockerfile:1.7
#
# One image for the API and the worker. It is built on the official Hermes image, which
# already contains Python 3.14, the Hermes environment (/opt/hermes/.venv) and Node 26.
# The digest pins Hermes v0.23.4 (commit 8fc0374); see docs/DESIGN.md, Hermes integration.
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
COPY packages/stats/package.json packages/stats/
RUN --mount=type=cache,id=agent-evals-pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# Full source with built workspace packages; used to run tests that need Hermes.
FROM deps AS dev
COPY . .
RUN pnpm build:packages
ENV AGENT_EVALS_RUNNER=/app/runner/hermes_runner.py
CMD ["pnpm", "--filter", "@agent-evals/api", "test:contract"]

FROM dev AS build
RUN pnpm --filter @agent-evals/api build && pnpm --filter @agent-evals/web run build-only

# Runtime: the API and the worker run as root inside the container; agents run as one of
# the per-slot users below and cannot read /app (suites, checks, skills library, env).
FROM build AS runtime
ENV NODE_ENV=production \
    PORT=8080 \
    CATALOG_DIR=/app \
    DATA_DIR=/var/lib/agent-evals \
    WEB_DIST_DIR=/app/apps/web/dist \
    HERMES_PYTHON=/opt/hermes/.venv/bin/python \
    RUNNER_PATH=/opt/agent-evals-runner/hermes_runner.py \
    SANDBOX_UID_BASE=20000
RUN mkdir -p /opt/agent-evals-runner /var/lib/agent-evals \
    && cp /app/runner/hermes_runner.py /opt/agent-evals-runner/ \
    && chmod 755 /opt/agent-evals-runner && chmod 644 /opt/agent-evals-runner/hermes_runner.py \
    && for slot in $(seq 0 15); do \
         useradd --uid $((20000 + slot)) --no-create-home --shell /usr/sbin/nologin "agent-slot-${slot}"; \
       done \
    && chmod 711 /var/lib/agent-evals \
    && chmod 700 /app
EXPOSE 8080
CMD ["node", "apps/api/dist/main.js"]
