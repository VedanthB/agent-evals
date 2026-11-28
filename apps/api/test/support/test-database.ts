/**
 * Creates a throwaway Postgres database per test file on the development server
 * (`docker compose -f compose.yaml -f compose.dev.yaml up -d db`), and drops it after.
 */
import { randomBytes } from 'node:crypto';
import pg from 'pg';

const ADMIN_URL =
  process.env.TEST_DATABASE_ADMIN_URL ??
  'postgres://agent_evals:agent_evals@127.0.0.1:5433/agent_evals';

export async function createTestDatabase(): Promise<{ url: string; drop: () => Promise<void> }> {
  const name = `agent_evals_test_${randomBytes(4).toString('hex')}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  try {
    await admin.connect();
  } catch (error) {
    throw new Error(
      `Cannot reach the test Postgres at ${ADMIN_URL} (${String(error)}). Start it with: ` +
        'docker compose -f compose.yaml -f compose.dev.yaml up -d db',
    );
  }
  await admin.query(`CREATE DATABASE "${name}"`);
  await admin.end();
  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  return {
    url: url.toString(),
    drop: async () => {
      const cleanup = new pg.Client({ connectionString: ADMIN_URL });
      await cleanup.connect();
      await cleanup.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
      await cleanup.end();
    },
  };
}
