import type { Session } from "shared";

const SESSION_KEY = "blackjack.session";
const NAME_KEY = "blackjack.name";

export type SavedSession = { code: string; token: string; playerId: string };

export function loadSession(): SavedSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as unknown;
    if (!value || typeof value !== "object") return null;
    const record = value as Record<string, unknown>;
    if (typeof record.code !== "string" || typeof record.token !== "string") return null;
    return {
      code: record.code,
      token: record.token,
      playerId: typeof record.playerId === "string" ? record.playerId : "",
    };
  } catch {
    return null;
  }
}

export function saveSession(session: Session): void {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Gizli sekmede depolama kapalı olabilir; oyun bu sekmede yine çalışır.
  }
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // yoksay
  }
}

export function loadPlayerName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function savePlayerName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // yoksay
  }
}
