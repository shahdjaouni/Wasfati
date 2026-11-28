import { WEEKDAYS } from '../home/today';
import type { Settings } from '../types';

export interface DailyReminder {
  hour: number;
  minute: number;
  /** JavaScript weekday, 0 Sunday through 6 Saturday. */
  weekday: number;
  title: string;
  body: string;
}

/** Thursday when the saved day is missing or outside 0–6. */
export function clampWeekday(weekday: number): number {
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) return 4;
  return weekday;
}

/** Expo weekly triggers use 1 for Sunday through 7 for Saturday. */
export function expoWeekday(weekday: number): number {
  return clampWeekday(weekday) + 1;
}

export function clampClock(hour: number, minute: number): { hour: number; minute: number } {
  const safeHour = Number.isFinite(hour) ? Math.min(23, Math.max(0, Math.trunc(hour))) : 18;
  const safeMinute = Number.isFinite(minute) ? Math.min(59, Math.max(0, Math.trunc(minute))) : 0;
  return { hour: safeHour, minute: safeMinute };
}

export function reminderRequest(settings: Settings): DailyReminder | null {
  if (!settings.reminderEnabled) return null;
  const clock = clampClock(settings.reminderHour, settings.reminderMinute);
  return {
    ...clock,
    weekday: clampWeekday(settings.reminderWeekday),
    title: 'سُفرة',
    body: 'راجع قائمة المشتريات وأرسلها إلى السوبرماركت',
  };
}

/** 18:00 becomes 6:00 م. */
export function formatArabicClock(hour: number, minute: number): string {
  const clock = clampClock(hour, minute);
  const suffix = clock.hour >= 12 ? 'م' : 'ص';
  const hour12 = clock.hour % 12 || 12;
  return `${hour12}:${String(clock.minute).padStart(2, '0')} ${suffix}`;
}

export function reminderPhrase(weekday: number, hour: number, minute: number): string {
  return `ذكّريني ${WEEKDAYS[clampWeekday(weekday)]} ${formatArabicClock(hour, minute)} أراجع وأبعت`;
}

export function formatClock(hour: number, minute: number): string {
  const clock = clampClock(hour, minute);
  return `${String(clock.hour).padStart(2, '0')}:${String(clock.minute).padStart(2, '0')}`;
}
