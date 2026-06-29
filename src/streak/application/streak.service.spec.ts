import { computeNextStreak } from './streak.service';

describe('computeNextStreak', () => {
  it('increments when last active was yesterday', () => {
    const res = computeNextStreak({
      current: { currentStreak: 2, lastActiveAt: new Date('2026-04-18T12:00:00.000Z') },
      activityDate: new Date('2026-04-19T05:00:00.000Z'),
    });
    expect(res.currentStreak).toBe(3);
    expect(res.lastActiveAt?.toISOString()).toBe('2026-04-19T00:00:00.000Z');
  });

  it('resets when last active was before yesterday', () => {
    const res = computeNextStreak({
      current: { currentStreak: 10, lastActiveAt: new Date('2026-04-15T00:00:00.000Z') },
      activityDate: new Date('2026-04-19T05:00:00.000Z'),
    });
    expect(res.currentStreak).toBe(1);
  });

  it('does not change when already active today', () => {
    const res = computeNextStreak({
      current: { currentStreak: 4, lastActiveAt: new Date('2026-04-19T00:00:00.000Z') },
      activityDate: new Date('2026-04-19T18:00:00.000Z'),
    });
    expect(res.currentStreak).toBe(4);
    expect(res.lastActiveAt?.toISOString()).toBe('2026-04-19T00:00:00.000Z');
  });
});

