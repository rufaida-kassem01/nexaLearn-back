export type StreakState = {
  currentStreak: number;
  lastActiveAt: Date | null;
};

export function computeNextStreak(input: {
  current: StreakState;
  activityDate: Date;
}): StreakState {
  const today = startOfUtcDay(input.activityDate);
  const last = input.current.lastActiveAt
    ? startOfUtcDay(input.current.lastActiveAt)
    : null;

  if (last && last.getTime() === today.getTime()) {
    return input.current;
  }

  if (last && last.getTime() === addUtcDays(today, -1).getTime()) {
    return { currentStreak: input.current.currentStreak + 1, lastActiveAt: today };
  }

  return { currentStreak: 1, lastActiveAt: today };
}

function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function addUtcDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 24 * 60 * 60 * 1000);
}

