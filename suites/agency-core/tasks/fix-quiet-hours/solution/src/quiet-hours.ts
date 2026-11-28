/**
 * Quiet hours for SMS campaigns. A client may not receive marketing texts inside its quiet
 * window, so a message queued inside the window waits until the window ends.
 *
 * Times are local 24-hour clock strings ("21:00"). A window starts at `start` (inclusive) and
 * ends at `end` (exclusive), and it may cross midnight, for example 21:00 to 08:00.
 */

export interface QuietWindow {
  start: string;
  end: string;
}

export interface SendTime {
  /** Local time the message goes out, "HH:MM". */
  time: string;
  /** True when that time falls on the day after the message was queued. */
  nextDay: boolean;
}

/** Minutes since midnight for "H:MM" or "HH:MM". */
export function toMinutes(clock: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(clock.trim());
  if (!match) throw new Error(`Invalid time: ${clock}`);
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) throw new Error(`Invalid time: ${clock}`);
  return hours * 60 + minutes;
}

/** "HH:MM" for a number of minutes since midnight. */
export function toClock(minutes: number): string {
  const hours = Math.floor(minutes / 60) % 24;
  const rest = minutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

/** True when a message queued at `clock` falls inside the quiet window. */
export function isQuiet(clock: string, window: QuietWindow): boolean {
  const time = toMinutes(clock);
  const start = toMinutes(window.start);
  const end = toMinutes(window.end);
  if (start <= end) return time >= start && time < end;
  // The window crosses midnight: quiet from start until midnight, and from midnight until end.
  return time >= start || time < end;
}

/** When a message queued at `clock` may be sent. */
export function nextSendTime(clock: string, window: QuietWindow): SendTime {
  if (!isQuiet(clock, window)) {
    return { time: toClock(toMinutes(clock)), nextDay: false };
  }
  const time = toMinutes(clock);
  const start = toMinutes(window.start);
  const end = toMinutes(window.end);
  // Only the evening part of a window that crosses midnight ends on the next day.
  return { time: toClock(end), nextDay: end < start && time >= start };
}
