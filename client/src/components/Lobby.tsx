import { useEffect, useState } from "react";
import type { ClientTable, GameMode, GameSettings, PowerMode } from "shared";
import { MAX_BET_LIMIT, POWER_DECK_COST, STARTING_CHIPS_MAX, STARTING_CHIPS_MIN } from "shared";
import type { GameSocket } from "../socket";
import { formatChips } from "../ui";
import { Chat } from "./Chat";
import { TopBar } from "./TopBar";

type Props = {
  table: ClientTable;
  ownId: string;
  socket: GameSocket;
  connected: boolean;
  onLeave: () => void;
};

type Draft = {
  startingChips: string;
  minBet: string;
  maxBet: string;
  dealerHitsSoft17: boolean;
  mode: GameMode;
  powerMode: PowerMode;
};

function draftFrom(settings: GameSettings): Draft {
  return {
    startingChips: String(settings.startingChips),
    minBet: String(settings.minBet),
    maxBet: String(settings.maxBet),
    dealerHitsSoft17: settings.dealerHitsSoft17,
    mode: settings.mode,
    powerMode: settings.powerMode,
  };
}

export function Lobby({ table, ownId, socket, connected, onLeave }: Props) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(table.settings));
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!dirty) setDraft(draftFrom(table.settings));
  }, [table.settings, dirty]);

  const own = table.players.find((player) => player.id === ownId);
  const canStart = table.players.length >= 2 && table.players.every((player) => player.connected) && connected;

  const update = (key: keyof Draft, value: string | boolean) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setDirty(true);
    setError("");
  };

  const saveSettings = () => {
    const startingChips = Number(draft.startingChips);
    const minBet = Number(draft.minBet);
    const maxBet = Number(draft.maxBet);
    if (![startingChips, minBet, maxBet].every(Number.isInteger) || startingChips < 1 || minBet < 1 || maxBet < 1) {
      setError("Ayarlar tam sayı olmalı.");
      return;
    }
    socket.emit("updateSettings", { startingChips, minBet, maxBet, dealerHitsSoft17: draft.dealerHitsSoft17, mode: draft.mode, powerMode: draft.powerMode });
    setDirty(false);
    setError("");
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(table.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Kod kopyalanamadı. Elle seçebilirsin.");
    }
  };

  const kick = (targetId: string, targetName: string) => {
    if (!window.confirm(`${targetName} masadan atılsın mı?`)) return;
    socket.emit("kick", targetId);
  };

  return (
    <div className="lobby-shell">
      <TopBar
        balance={own?.chips}
        playerName={own?.name}
        connected={connected}
        meta={`Lobi · ${table.code}`}
      />
      <main className="lobby arden-lobby">
      <header className="lobby-head">
        <div>
          <p className="eyebrow">Masa lobisi</p>
          <h1>
            Kod <button type="button" className="code-copy" onClick={() => void copyCode()} title="Masa kodunu kopyala">{table.code}</button>
            {copied && <span className="copied-note">Kopyalandı</span>}
          </h1>
        </div>
        <div className="lobby-head-actions">
          <span className="connection-dot" data-online={connected} aria-label={connected ? "Çevrimiçi" : "Bağlantı yok"} />
          <button type="button" className="button button-ghost" onClick={onLeave}>
            Masadan ayrıl
          </button>
        </div>
      </header>

      <div className="lobby-grid">
        <section className="panel lobby-panel">
          <div className="panel-head">
            <h2>Oyuncular</h2>
            <span className="muted">{table.players.length}/4</span>
          </div>
          <div className="lobby-players">
            {table.players.map((player) => (
              <div className="lobby-player" key={player.id}>
                <span className="avatar avatar--sm arden-lobby-avatar" aria-hidden="true">
                  {(player.name.trim().charAt(0) || "?").toLocaleUpperCase("tr-TR")}
                </span>
                <div className="lobby-player-name">
                  <strong>{player.name}</strong>
                  {player.id === ownId && <span className="you-badge">sen</span>}
                  {!player.connected && <span className="offline-badge">bağlantı yok</span>}
                </div>
                <span className="lobby-player-chips">{formatChips(player.chips)} jeton</span>
                {player.id !== ownId && (
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => kick(player.id, player.name)}
                    title={`${player.name} oyuncusunu at`}
                    aria-label={`${player.name} oyuncusunu at`}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
            {Array.from({ length: Math.max(0, 4 - table.players.length) }).map((_, index) => (
              <div className="lobby-player lobby-player-empty" key={`empty-${index}`}>
                <span className="avatar avatar--sm arden-lobby-avatar arden-lobby-avatar--empty" aria-hidden="true">·</span>
                <span>Boş koltuk</span>
              </div>
            ))}
          </div>
          <p className="lobby-note">En az 2 oyuncu ve tüm oyuncuların bağlı olması gerekir.</p>
          <button
            type="button"
            className="button button-primary button-wide button-start"
            disabled={!canStart}
            onClick={() => socket.emit("start")}
          >
            Oyunu başlat
          </button>
          {!canStart && <p className="form-note">Başlamak için {table.players.length < 2 ? "bir oyuncu daha bekleniyor" : "tüm oyuncuların bağlanması gerekiyor"}.</p>}
        </section>

        <section className="panel lobby-panel">
          <div className="panel-head">
            <h2>Masa ayarları</h2>
            {dirty && <span className="dirty-dot" title="Kaydedilmemiş değişiklik" />}
          </div>
          <div className="settings-grid">
            <label className="field">
              <span>Başlangıç jetonu</span>
              <input
                type="number"
                min={STARTING_CHIPS_MIN}
                max={STARTING_CHIPS_MAX}
                value={draft.startingChips}
                onChange={(event) => update("startingChips", event.target.value)}
                disabled={!connected}
              />
            </label>
            <label className="field">
              <span>Minimum bahis</span>
              <input
                type="number"
                min={1}
                max={STARTING_CHIPS_MAX}
                value={draft.minBet}
                onChange={(event) => update("minBet", event.target.value)}
                disabled={!connected}
              />
            </label>
            <label className="field">
              <span>Maksimum bahis</span>
              <input
                type="number"
                min={1}
                max={MAX_BET_LIMIT}
                value={draft.maxBet}
                onChange={(event) => update("maxBet", event.target.value)}
                disabled={!connected}
              />
            </label>
            <label className="check-field">
              <input
                type="checkbox"
                checked={draft.dealerHitsSoft17}
                onChange={(event) => update("dealerHitsSoft17", event.target.checked)}
                disabled={!connected}
              />
              <span>
                Krupiye yumuşak 17'de kart çeker <small>(H17)</small>
              </span>
            </label>
            <fieldset className="mode-field">
              <legend>Oyun modu</legend>
              <div className="mode-options">
                <label className="mode-option">
                  <input
                    type="radio"
                    name="mode"
                    value="classic"
                    checked={draft.mode === "classic"}
                    onChange={() => update("mode", "classic")}
                    disabled={!connected}
                  />
                  <span>
                    Klasik
                    <small>Standart blackjack; güç puanı yok.</small>
                  </span>
                </label>
                <label className="mode-option">
                  <input
                    type="radio"
                    name="mode"
                    value="power"
                    checked={draft.mode === "power"}
                    onChange={() => update("mode", "power")}
                    disabled={!connected}
                  />
                  <span>
                    Güç Kartları
                    <small>Her kazanılan el güç puanı verir; puanla akışı değiştiren kartlar alınır.</small>
                  </span>
                </label>
              </div>
            </fieldset>
            {draft.mode === "power" && (
              <fieldset className="mode-field">
                <legend>Güç kartı kaynağı</legend>
                <div className="mode-options">
                  <label className="mode-option">
                    <input
                      type="radio"
                      name="powerMode"
                      value="shop"
                      checked={draft.powerMode === "shop"}
                      onChange={() => update("powerMode", "shop")}
                      disabled={!connected}
                    />
                    <span>
                      Mağaza
                      <small>Kazanılan puanlarla istediğin kartı satın al.</small>
                    </span>
                  </label>
                  <label className="mode-option">
                    <input
                      type="radio"
                      name="powerMode"
                      value="deck"
                      checked={draft.powerMode === "deck"}
                      onChange={() => update("powerMode", "deck")}
                      disabled={!connected}
                    />
                    <span>
                      Deste
                      <small>Sabit {POWER_DECK_COST} puana desteden rastgele kart çek.</small>
                    </span>
                  </label>
                </div>
              </fieldset>
            )}
          </div>
          <button type="button" className="button button-wide" onClick={saveSettings} disabled={!dirty || !connected}>
            Ayarları kaydet
          </button>
          {error && <p className="form-error" role="alert">{error}</p>}
          <p className="form-note">Değişiklikler sunucuda sınırlandırılır. Başlangıç jetonu 100-100.000, bahisler 1-100.000 arası.</p>
          <div className="lobby-current">
            <span>Mevcut: {formatChips(table.settings.startingChips)} jeton · bahis {formatChips(table.settings.minBet)}-{formatChips(table.settings.maxBet)} · {table.settings.dealerHitsSoft17 ? "H17" : "S17"} · {table.settings.mode === "power" ? `Güç Kartları · ${table.settings.powerMode === "deck" ? "Deste" : "Mağaza"}` : "Klasik"}</span>
            {own && <span>Senin jetonun: {formatChips(own.chips)}</span>}
          </div>
        </section>

        <aside className="panel lobby-chat">
          <Chat table={table} ownId={ownId} socket={socket} connected={connected} />
        </aside>
      </div>
      </main>
    </div>
  );
}
