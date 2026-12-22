import type { CheckFrequency } from '@taughtly/contracts';

const MINUTE_MS = 60_000;
/** A slot missed by more than this is skipped, not run late. */
export const LATE_LIMIT_MINUTES = 60;

export function isTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone });
    return true;
  } catch {
    return false;
  }
}

const formats = new Map<string, Intl.DateTimeFormat>();

function localParts(at: Date, timeZone: string) {
  let format = formats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hourCycle: 'h23',
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    formats.set(timeZone, format);
  }
  const parts = Object.fromEntries(
    format.formatToParts(at).map(({ type, value }) => [type, value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: parts.weekday ?? '',
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

interface Timing {
  frequency: CheckFrequency;
  /** `HH:MM`. Hourly checks use only the minutes. */
  time: string;
  timeZone: string;
}

/**
 * The most recent local slot, such as `2026-12-22 08:00`, that fell in the last hour and not
 * before `notBefore`; otherwise null. The key is local time, so a clock that goes back an hour
 * cannot run the same slot twice, and a slot that does not exist that day is skipped.
 */
export function dueSlot({ frequency, time, timeZone }: Timing, now: Date, notBefore: Date) {
  const [hour, minute] = time.split(':').map(Number);
  const start = Math.floor(now.getTime() / MINUTE_MS) * MINUTE_MS;
  for (let back = 0; back < LATE_LIMIT_MINUTES; back++) {
    const at = new Date(start - back * MINUTE_MS);
    if (at < notBefore) return null;
    const local = localParts(at, timeZone);
    if (local.minute !== minute) continue;
    if (frequency !== 'hourly' && local.hour !== hour) continue;
    if (frequency === 'weekdays' && (local.weekday === 'Sat' || local.weekday === 'Sun')) continue;
    return `${local.date} ${String(local.hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  }
  return null;
}

/** The UTC day, such as `2026-12-22`. The cloud browser allowance resets at its end. */
export const utcDay = (at: Date) => at.toISOString().slice(0, 10);
