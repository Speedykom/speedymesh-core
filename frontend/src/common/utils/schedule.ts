export const SCHEDULE_PRESETS = [
  '@once',
  '@hourly',
  '@daily',
  '@weekly',
  '@monthly',
  '@yearly',
] as const;

export type SchedulePreset = (typeof SCHEDULE_PRESETS)[number];

export const NO_SCHEDULE_LABEL = '—';

const UNSCHEDULED = new Set(['', 'none', 'null', 'undefined']);

export function normalizeSchedule(schedule: unknown): string | null {
  const raw =
    typeof schedule === 'object' && schedule !== null
      ? (schedule as { value?: unknown }).value
      : schedule;

  if (typeof raw !== 'string') return null;

  const trimmed = raw.trim();
  return UNSCHEDULED.has(trimmed.toLowerCase()) ? null : trimmed;
}

export function scheduleLabelKey(schedule: unknown): string {
  const value = normalizeSchedule(schedule);
  if (value && (SCHEDULE_PRESETS as readonly string[]).includes(value)) {
    return `schedule_intervals.${value.slice(1)}`;
  }
  return 'schedule_intervals.default';
}

export function formatSchedule(
  schedule: unknown,
  t: (key: string) => string
): string {
  const value = normalizeSchedule(schedule);
  if (!value) return NO_SCHEDULE_LABEL;
  if ((SCHEDULE_PRESETS as readonly string[]).includes(value)) {
    return t(`schedule_intervals.${value.slice(1)}`);
  }
  return value;
}
