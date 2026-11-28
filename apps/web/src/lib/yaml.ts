/**
 * Writes a plain JSON definition as YAML, so it reads the way its file does. Postgres stores
 * definitions as jsonb, which reorders keys, so known keys are put back in file order.
 */
// One list serves every level: `provider` only appears inside `model`, where it leads.
const KEY_ORDER = [
  'provider',
  'id',
  'name',
  'description',
  'model',
  'reasoning',
  'enabled',
  'effort',
  'routing',
  'mockErrorRate',
  'toolsets',
  'skills',
  'memory',
  'maxTurns',
];

const rank = (key: string) => {
  const index = KEY_ORDER.indexOf(key);
  return index === -1 ? KEY_ORDER.length : index;
};

/** YAML 1.1 reads these unquoted as booleans, numbers or null. */
const AMBIGUOUS =
  /^(?:y|n|yes|no|on|off|true|false|null|~|[-+]?(?:\d[\d_]*)?\.?\d+(?:e[-+]?\d+)?)$/i;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A value that fits on its key's line: scalars, flat lists and empty objects. */
function inline(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(inline).join(', ')}]`;
  if (isObject(value)) return Object.keys(value).length ? JSON.stringify(value) : '{}';
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'string') return String(value);
  const plain =
    value !== '' &&
    !AMBIGUOUS.test(value) &&
    !/^[\s\-?:,[\]{}#&*!|>'"%@`]/.test(value) &&
    !/(?::\s|\s#|\n|\s$)/.test(value);
  return plain ? value : JSON.stringify(value);
}

function lines(value: Record<string, unknown>, depth: number): string[] {
  const pad = '  '.repeat(depth);
  return Object.keys(value)
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .flatMap((key) => {
      const item = value[key];
      return isObject(item) && Object.keys(item).length > 0
        ? [`${pad}${key}:`, ...lines(item, depth + 1)]
        : [`${pad}${key}: ${inline(item)}`];
    });
}

export function toYaml(value: Record<string, unknown>): string {
  return lines(value, 0).join('\n');
}
