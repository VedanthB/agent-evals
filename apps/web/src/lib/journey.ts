/**
 * Small per-browser reminders of what someone has already done, for the Overview's next
 * steps. Browser storage can be unavailable (private windows, blocked storage), so every
 * access is guarded and the app works without it.
 */
const INSPECTED_RUN = 'agent-evals:inspected-failed-run';
const INTRO_HIDDEN = 'agent-evals:intro-hidden';

function read(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function write(key: string, value: boolean): void {
  try {
    if (value) window.localStorage.setItem(key, '1');
    else window.localStorage.removeItem(key);
  } catch {
    // Storage unavailable: the reminder simply isn't kept.
  }
}

export const hasInspectedRun = () => read(INSPECTED_RUN);
export const markInspectedRun = () => write(INSPECTED_RUN, true);
export const isIntroHidden = () => read(INTRO_HIDDEN);
export const setIntroHidden = (hidden: boolean) => write(INTRO_HIDDEN, hidden);
