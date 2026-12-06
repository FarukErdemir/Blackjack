import { useEffect, useState } from "react";
import type { ClientTable, PublicPlayer } from "shared";
import type { GameSocket } from "../socket";
import { formatChips } from "../ui";
import { Countdown } from "./Countdown";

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

  return (
    <section className="action-panel bet-panel" aria-label="Bahis">
      <div className="action-head">
        <div>
          <p className="eyebrow">Bahisler açık</p>
          <h2>Bahsini seç</h2>
        </div>
        <Countdown deadline={table.deadline} label="Kalan" />
      </div>

      <div className="bet-summary">
        <div>
          <span className="bet-label">Bahsin</span>
          <strong className="bet-amount">{formatChips(own.bet)} fiş</strong>
        </div>
        <span className="muted">Kullanılabilir {formatChips(own.chips)} fiş</span>
      </div>

      <div className="chip-row" aria-label="Hızlı bahis çipleri">
        {chips.map((chip) => (
          <button
            type="button"
            className="chip"
            key={chip}
            onClick={() => addChip(chip)}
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
        <button type="button" className="button" onClick={commit} disabled={!connected}>
          Uygula
        </button>
        {own.chips < table.settings.minBet && (
          <button type="button" className="button button-ghost" onClick={() => socket.emit("rebuy")} disabled={!connected}>
            Fiş al
          </button>
        )}
      </div>

      <div className="bet-footer">
        <p className="form-note">
          {allBetsReady
            ? "Tüm bahisler hazır. Herhangi bir oyuncu dağıtabilir."
            : `Minimum bahis ${formatChips(table.settings.minBet)} fiş. Tüm oyuncular bahis koyunca dağıtılır.`}
        </p>
        <button type="button" className="button button-primary" onClick={() => socket.emit("deal")} disabled={!canDeal}>
          Dağıt
        </button>
      </div>
      <p className="form-note">
        Bahis {formatChips(table.settings.minBet)}–{formatChips(table.settings.maxBet)} fiş arasında olmalı.
      </p>
    </section>
  );
}
