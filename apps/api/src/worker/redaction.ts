/**
 * Removes secrets from anything about to be stored or exported. Applied at the ingest
 * boundary to every event payload, artifact and error message (DESIGN.md §15).
 */
const REDACTED = '[REDACTED]';
/** Anthropic and OpenRouter keys, whatever the run printed them as. */
const PROVIDER_KEY = /sk-(?:ant|or)-[A-Za-z0-9_-]{8,}/g;
/** Shorter values would redact ordinary words; real secrets are much longer. */
const MIN_SECRET_LENGTH = 8;

export type Redactor = <T>(value: T) => T;

export function createRedactor(secrets: (string | undefined)[]): Redactor {
  const literals = secrets.filter(
    (secret): secret is string => !!secret && secret.length >= MIN_SECRET_LENGTH,
  );
  const redactString = (text: string): string => {
    let result = text.replace(PROVIDER_KEY, REDACTED);
    for (const secret of literals) result = result.split(secret).join(REDACTED);
    return result;
  };
  const walk = (value: unknown): unknown => {
    if (typeof value === 'string') return redactString(value);
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([key, nested]) => [
          key,
          walk(nested),
        ]),
      );
    }
    return value;
  };
  return <T>(value: T) => walk(value) as T;
}
