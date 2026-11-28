/** Formatting for numbers the report shows. Every function returns "—" for missing values. */

const DASH = '—';

/** 0.6423 → "64%". */
export function percent(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return DASH;
  return `${(value * 100).toFixed(digits)}%`;
}

/** A difference in fractions, as signed percentage points: 0.23 → "+23 pts". */
export function points(value: number | null | undefined, digits = 0, unit = true): string {
  if (value === null || value === undefined || Number.isNaN(value)) return DASH;
  const rounded = Number((value * 100).toFixed(digits));
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  return `${sign}${Math.abs(rounded).toFixed(digits)}${unit ? ' pts' : ''}`;
}

/** Dollars with precision that suits the size: $0.0042, $0.48, $12.30. */
export function usd(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return DASH;
  if (value === 0) return '$0.00';
  const digits = Math.abs(value) < 0.01 ? 4 : Math.abs(value) < 1 ? 3 : 2;
  return `$${value.toFixed(digits)}`;
}

/** Signed dollars for differences. */
export function usdDelta(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return DASH;
  return `${value > 0 ? '+' : value < 0 ? '−' : ''}${usd(Math.abs(value))}`;
}

export function seconds(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return DASH;
  // Round before splitting, so 119.6 s reads "2 min 0 s" rather than "1 min 60 s".
  if (value < 59.5) return `${value.toFixed(value < 0.995 ? 2 : value < 9.95 ? 1 : 0)} s`;
  const total = Math.round(value);
  return `${Math.floor(total / 60)} min ${total % 60} s`;
}

export function duration(ms: number | null | undefined): string {
  return ms === null || ms === undefined ? DASH : seconds(ms / 1000);
}

export function count(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return DASH;
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

/** 950 → "950", 14 960 → "15.0k", 182 000 → "182k", 1 250 000 → "1.25M". */
export function tokens(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return DASH;
  const abs = Math.abs(value);
  if (abs < 1000) return String(Math.round(value));
  if (abs < 100_000) return `${(value / 1000).toFixed(1)}k`;
  if (abs < 1_000_000) return `${Math.round(value / 1000)}k`;
  return `${(value / 1_000_000).toFixed(2)}M`;
}

/** Joins hard-wrapped lines back into paragraphs, keeping lists, blank lines and code fences. */
export function reflow(text: string): string {
  const out: string[] = [];
  let fenced = false;
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    if (/^\s*```/.test(line)) fenced = !fenced;
    const previous = out.at(-1);
    const continues =
      !fenced &&
      previous !== undefined &&
      previous.trim() !== '' &&
      !/^\s*```/.test(previous) &&
      line.trim() !== '' &&
      !/^\s*([-*•]|\d+[.)])\s/.test(line) &&
      // A wrapped line starts lower-case, or is indented under a list item.
      (/^[a-z(]/.test(line.trim()) || /^\s{2,}\S/.test(line));
    if (continues) out[out.length - 1] = `${previous} ${line.trim()}`;
    else out.push(line);
  }
  return out.join('\n');
}

/** "+23 pts (95% CI +9 to +37)". */
export function intervalText(estimate: number, low: number | null, high: number | null): string {
  if (low === null || high === null) return points(estimate);
  return `${points(estimate)} (95% CI ${points(low, 0, false)} to ${points(high, 0, false)})`;
}

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

/** "3 minutes ago", falling back to a date after a week. */
export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return DASH;
  const diff = (new Date(iso).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return relative.format(Math.round(diff), 'second');
  if (abs < 3600) return relative.format(Math.round(diff / 60), 'minute');
  if (abs < 86_400) return relative.format(Math.round(diff / 3600), 'hour');
  if (abs < 604_800) return relative.format(Math.round(diff / 86_400), 'day');
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return DASH;
  return new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** `agency-core/dedupe-contacts` → `dedupe-contacts`. */
export function taskSlug(taskId: string): string {
  return taskId.split('/').at(-1) ?? taskId;
}

export function shortId(id: string): string {
  return id.slice(0, 8);
}
