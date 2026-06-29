export function parseDurationMs(input: string, fallback: number): number {
  const match = /^(\d+)(m|h|d)$/.exec(input.trim());
  if (!match) return fallback;
  const amount = Number(match[1]);
  if (!Number.isSafeInteger(amount) || amount <= 0) return fallback;
  const unit = match[2];
  if (unit === 'm') return amount * 60 * 1000;
  if (unit === 'h') return amount * 60 * 60 * 1000;
  return amount * 24 * 60 * 60 * 1000;
}
