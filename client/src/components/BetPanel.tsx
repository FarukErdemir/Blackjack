import { useEffect, useState } from "react";
import type { ClientTable, PublicPlayer } from "shared";
import type { GameSocket } from "../socket";
import { formatChips } from "../ui";

const CHIPS = [10, 25, 50, 100, 500];

type Props = {
  table: ClientTable;
  own: PublicPlayer;
  socket: GameSocket;
  connected: boolean;
};

export function BetPanel({ table, own, socket, connected }: Props) {
  const [value, setValue] = useState(String(own.bet));
  const maxAvailable = Math.min(table.settings.maxBet, own.chips);
  const allBetsReady = table.players.every(
    (player) => player.bet >= table.settings.minBet && player.bet <= player.chips,
  );
  const canDeal = connected && allBetsReady && table.players.length >= 2;
  const chips = CHIPS.filter((chip) => chip <= table.settings.maxBet);

  useEffect(() => {
    setValue(String(own.bet));
  }, [own.bet]);

  const sendBet = (amount: number) => {
    const clamped = Math.min(Math.max(0, Math.trunc(amount)), maxAvailable);
    socket.emit("setBet", clamped);
    setValue(String(clamped));
  };

  const commit = () => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      setValue(String(own.bet));
      return;
    }
    sendBet(parsed);
  };

  const addChip = (chip: number) => {
    sendBet(own.bet + chip);
  };

  // Çipten oyuncunun bahis noktasına uçan disk; motion azaltma tercihine saygılı.
  const flyChip = (origin: HTMLElement) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const escaped = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(own.id) : own.id;
    const spot = document.querySelector<HTMLElement>(`[data-bet-spot="${escaped}"]`);
    if (!spot) return;
    const from = origin.getBoundingClientRect();
    const to = spot.getBoundingClientRect();
    const chip = document.createElement("span");
    chip.className = "fly-chip";
    chip.setAttribute("aria-hidden", "true");
    chip.style.left = `${from.left + from.width / 2 - 11}px`;
    chip.style.top = `${from.top + from.height / 2 - 11}px`;
    document.body.appendChild(chip);
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const animation = chip.animate(
      [
        { transform: "translate3d(0,0,0) scale(1)", opacity: 1 },
        { transform: `translate3d(${dx}px, ${dy}px, 0) scale(.6)`, opacity: 0.85 },
      ],
      { duration: 460, easing: "cubic-bezier(.2,.9,.3,1)" },
    );
    animation.onfinish = () => chip.remove();
  };

  return (
    <section className="action-panel bet-panel" aria-label="Bahis">
      <div className="action-head">
        <p className="eyebrow">Bahisler açık</p>
        <h2>Bahsini seç</h2>
      </div>

      <div className="bet-summary">
        <div className="bet-summary-main">
          <span className="bet-label">Bahsin</span>
          <strong className="bet-amount">{formatChips(own.bet)} <small>fiş</small></strong>
        </div>
        <span className="bet-available">Kullanılabilir <b>{formatChips(own.chips)}</b></span>
      </div>

      <div className="chip-row" aria-label="Hızlı bahis çipleri">
        {chips.map((chip) => (
          <button
            type="button"
            className="chip"
            key={chip}
            onClick={(event) => {
              addChip(chip);
              const tray = document.querySelector<HTMLElement>("[data-dealer-tray]");
              flyChip(tray && tray.offsetParent ? tray : event.currentTarget);
            }}
            disabled={!connected || own.bet >= maxAvailable}
          >
            +{chip}
          </button>
        ))}
        <button
          type="button"
          className="chip chip-max"
          onClick={() => sendBet(maxAvailable)}
          disabled={!connected || maxAvailable < table.settings.minBet}
        >
          Maks
        </button>
        <button type="button" className="chip chip-clear" onClick={() => sendBet(0)} disabled={!connected || own.bet === 0}>
          Temizle
        </button>
      </div>

      <div className="bet-input-row">
        <label className="field bet-input">
          <span>Tam tutar</span>
          <input
            type="number"
            min={0}
            max={maxAvailable}
            step={1}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === "Enter") commit();
            }}
            disabled={!connected}
          />
        </label>
        <button type="button" className="button button-small" onClick={commit} disabled={!connected}>
          Uygula
        </button>
        {own.chips < table.settings.minBet && (
          <button type="button" className="button button-ghost" onClick={() => socket.emit("rebuy")} disabled={!connected}>
            Fiş al
          </button>
        )}
      </div>

      <div className="bet-footer">
        <div className="bet-footer-copy">
          <p className="form-note">
            {allBetsReady
              ? "Tüm bahisler hazır. Herhangi bir oyuncu dağıtabilir."
              : "Tüm oyuncular bahis koyunca dağıtılır."}
          </p>
          <p className="form-note bet-limits">
            Bahis {formatChips(table.settings.minBet)}–{formatChips(table.settings.maxBet)} fiş arasında olmalı.
          </p>
        </div>
        <button type="button" className="button button-primary button-deal" onClick={() => socket.emit("deal")} disabled={!canDeal}>
          Dağıt
        </button>
      </div>
    </section>
  );
}
