export const BET_MS = 30_000;
export const INSURANCE_MS = 15_000;
export const PLAY_MS = 45_000;
export const SETTLE_MS = 20_000;
export const GRACE_MS = 60_000;
export const TICK_MS = 500;

export function deadlineFrom(ms: number, now = Date.now()): number {
  return now + ms;
}
