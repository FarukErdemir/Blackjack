import type { GameSettings } from "./types";

export const STARTING_CHIPS_MIN = 100;
export const STARTING_CHIPS_MAX = 100_000;
export const MAX_BET_LIMIT = 100_000;

export const DEFAULT_SETTINGS: GameSettings = {
  startingChips: 1000,
  minBet: 10,
  maxBet: 500,
  dealerHitsSoft17: false,
  mode: "classic",
  powerMode: "shop",
};

function int(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function normalizeSettings(
  patch: Partial<GameSettings>,
  base: GameSettings = DEFAULT_SETTINGS,
): GameSettings {
  const startingChips = clamp(int(patch.startingChips, base.startingChips), STARTING_CHIPS_MIN, STARTING_CHIPS_MAX);
  const minBet = clamp(int(patch.minBet, base.minBet), 1, startingChips);
  const maxBet = clamp(int(patch.maxBet, base.maxBet), minBet, MAX_BET_LIMIT);
  return {
    startingChips,
    minBet,
    maxBet,
    dealerHitsSoft17:
      typeof patch.dealerHitsSoft17 === "boolean" ? patch.dealerHitsSoft17 : base.dealerHitsSoft17,
    mode: patch.mode === "classic" || patch.mode === "power" ? patch.mode : base.mode,
    powerMode: patch.powerMode === "shop" || patch.powerMode === "deck" ? patch.powerMode : base.powerMode,
  };
}
