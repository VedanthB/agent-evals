/**
 * An OpenAI-compatible chat-completions server that replies from a script, for tests and
 * for the offline `mock` model config.
 *
 * Hermes is pointed at `http://<host>:<port>/runs/<runId>/v1`, so each run gets its own
 * script without anything run-specific in the prompt. The reply for a request is the
 * script step whose index equals the number of assistant messages already in the
 * conversation, which keeps the server stateless and the replay deterministic.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';

export interface MockToolCall {
  name: string;
  arguments: Record<string, unknown>;
}

export type MockStep =
  { kind: 'tools'; calls: MockToolCall[]; content?: string } | { kind: 'final'; content: string };

export interface MockScript {
  steps: MockStep[];
}

export interface MockModelServer {
  /** Base URL for a run, to pass to Hermes as `base_url`. */
  baseUrlFor(runId: string): string;
  register(runId: string, script: MockScript): void;
  unregister(runId: string): void;
  /** The script registered for a run, for the development-only simulated runner. */
  scriptFor(runId: string): MockScript | undefined;
  close(): Promise<void>;
}

export const MOCK_MODEL_ID = 'mock/scripted';
const MOCK_CONTEXT_LENGTH = 200_000;
const ROUTE = /^\/runs\/([A-Za-z0-9_.-]+)\/v1\/(chat\/completions|models)$/;

interface ChatRequest {
  model?: string;
  stream?: boolean;
  stream_options?: { include_usage?: boolean };
  messages?: Array<{ role?: string }>;
  tools?: Array<{ function?: { name?: string } }>;
}

/** Rough token count; Hermes only needs plausible, non-zero usage. */
function estimateTokens(value: unknown): number {
  return Math.max(1, Math.ceil(JSON.stringify(value ?? '').length / 4));
}

function readJson(request: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
    request.on('error', reject);
  });
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

/** Picks the step for this request; past the end of the script the model simply finishes. */
function nextStep(script: MockScript | undefined, request: ChatRequest): MockStep {
  if (!script) {
    return { kind: 'final', content: 'No mock script is registered for this run.' };
  }
  const assistantTurns = (request.messages ?? []).filter((m) => m.role === 'assistant').length;
  const step = script.steps[assistantTurns] ?? { kind: 'final', content: 'Done.' };
  if (step.kind === 'tools') {
    const offered = new Set((request.tools ?? []).map((tool) => tool.function?.name));
    const missing = step.calls.filter((call) => !offered.has(call.name)).map((call) => call.name);
    if (missing.length > 0) {
      return {
        kind: 'final',
        content: `MOCK ERROR: tools not offered by Hermes: ${missing.join(', ')}`,
      };
    }
  }
  return step;
}

function toolCallsFor(step: MockStep) {
  if (step.kind !== 'tools') return undefined;
  return step.calls.map((call) => ({
    id: `call_${randomUUID().replaceAll('-', '').slice(0, 24)}`,
    type: 'function' as const,
    function: { name: call.name, arguments: JSON.stringify(call.arguments) },
  }));
}

function respond(response: ServerResponse, request: ChatRequest, step: MockStep): void {
  const id = `chatcmpl-mock-${randomUUID()}`;
  const created = Math.floor(Date.now() / 1000);
  const model = request.model ?? MOCK_MODEL_ID;
  const content = step.content ?? null;
  const toolCalls = toolCallsFor(step);
  const finishReason = toolCalls ? 'tool_calls' : 'stop';
  const usage = {
    prompt_tokens: estimateTokens([request.messages, request.tools]),
    completion_tokens: estimateTokens([content, toolCalls]),
    total_tokens: 0,
  };
  usage.total_tokens = usage.prompt_tokens + usage.completion_tokens;

  if (!request.stream) {
    sendJson(response, 200, {
      id,
      object: 'chat.completion',
      created,
      model,
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content, ...(toolCalls ? { tool_calls: toolCalls } : {}) },
          finish_reason: finishReason,
        },
      ],
      usage,
    });
    return;
  }

  response.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  });
  const chunk = (delta: Record<string, unknown>, finish: string | null) =>
    `data: ${JSON.stringify({
      id,
      object: 'chat.completion.chunk',
      created,
      model,
      choices: [{ index: 0, delta, finish_reason: finish }],
    })}\n\n`;

  response.write(chunk({ role: 'assistant', content: '' }, null));
  if (content) response.write(chunk({ content }, null));
  toolCalls?.forEach((call, index) =>
    response.write(chunk({ tool_calls: [{ index, ...call }] }, null)),
  );
  response.write(chunk({}, finishReason));
  if (request.stream_options?.include_usage) {
    response.write(
      `data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created, model, choices: [], usage })}\n\n`,
    );
  }
  response.end('data: [DONE]\n\n');
}

/**
 * Starts the server on `host:port` (port 0 picks a free one). Listen on loopback only:
 * the server has no authentication and is meant for the worker's own runners.
 */
export async function startMockModelServer(
  options: { host?: string; port?: number } = {},
): Promise<MockModelServer> {
  const host = options.host ?? '127.0.0.1';
  const scripts = new Map<string, MockScript>();

  const server = createServer((request, response) => {
    const match = ROUTE.exec(new URL(request.url ?? '/', 'http://mock').pathname);
    if (!match) {
      sendJson(response, 404, { error: { message: 'not found', type: 'invalid_request_error' } });
      return;
    }
    const [, runId, resource] = match;
    if (resource === 'models') {
      sendJson(response, 200, {
        object: 'list',
        data: [
          {
            id: MOCK_MODEL_ID,
            object: 'model',
            owned_by: 'agent-evals',
            context_length: MOCK_CONTEXT_LENGTH,
          },
        ],
      });
      return;
    }
    if (request.method !== 'POST') {
      sendJson(response, 405, {
        error: { message: 'method not allowed', type: 'invalid_request_error' },
      });
      return;
    }
    readJson(request)
      .then((body) => {
        const chat = body as ChatRequest;
        respond(response, chat, nextStep(scripts.get(runId ?? ''), chat));
      })
      .catch(() =>
        sendJson(response, 400, {
          error: { message: 'invalid JSON body', type: 'invalid_request_error' },
        }),
      );
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, host, () => resolve());
  });
  const { port } = server.address() as AddressInfo;

  return {
    baseUrlFor: (runId) => `http://${host}:${port}/runs/${runId}/v1`,
    register: (runId, script) => void scripts.set(runId, script),
    unregister: (runId) => void scripts.delete(runId),
    scriptFor: (runId) => scripts.get(runId),
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections();
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}
