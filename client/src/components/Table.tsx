import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Card, ClientTable, PublicPlayer } from "shared";
import { cardLabel, handValue, isSoft } from "shared";
import type { GameSocket } from "../socket";
import { DEAL_STAGGER_MS } from "../sound";
import { PHASE_LABEL, formatChips, playerNet, signedChips } from "../ui";
import { Actions } from "./Actions";
import { BetPanel, PowerShop } from "./BetPanel";
import { CardView } from "./Card";
import { Chat } from "./Chat";
import { Countdown, phaseTotal } from "./Countdown";
import { InsurancePanel } from "./InsurancePanel";
import { Results } from "./Results";
import { Seat } from "./Seat";
import type { SeatSlot } from "./Seat";

type Props = {
  table: ClientTable;
  ownId: string;
  socket: GameSocket;
  connected: boolean;
  muted: boolean;
  onToggleMute: () => void;
  volume: number;
  onVolumeChange: (value: number) => void;
  onLeave: () => void;
};

/**
 * Her karta ilk göründüğü andaki dağıtım sırasını kalıcı olarak atar.
 * Aynı anda gelen kartlar 0, 320, 640… ms gecikmeyle kayar; sonradan tek gelen kart beklemeden gelir.
 */
function useDealDelays(table: ClientTable): { dealer: number[]; players: Map<string, number[]> } {
  const tracker = useRef<{ round: number; seen: Map<string, number> } | null>(null);
  if (!tracker.current) {
    const seen = new Map<string, number>();
    table.dealer.cards.forEach((_, index) => seen.set(`dealer-${index}`, 0));
    table.players.forEach((player) =>
      player.hands.forEach((hand, handIndex) => hand.cards.forEach((_, cardIndex) => seen.set(`player-${player.id}-${handIndex}-${cardIndex}`, 0))),
    );
    tracker.current = { round: table.round, seen };
  }
  const state = tracker.current;
  if (state.round !== table.round || table.phase === "betting") {
    state.round = table.round;
    state.seen.clear();
  }
  let next = 0;
  const delayFor = (id: string): number => {
    const assigned = state.seen.get(id);
    if (assigned !== undefined) return assigned;
    const delay = next * DEAL_STAGGER_MS;
    next += 1;
    state.seen.set(id, delay);
    return delay;
  };
  const dealer = table.dealer.cards.map((_, index) => delayFor(`dealer-${index}`));
  const players = new Map<string, number[]>();
  for (const player of table.players) {
    const delays: number[] = [];
    player.hands.forEach((hand, handIndex) => hand.cards.forEach((_, cardIndex) => delays.push(delayFor(`player-${player.id}-${handIndex}-${cardIndex}`))));
    players.set(player.id, delays);
  }
  return { dealer, players };
}

function DealerArea({ table, dealDelays }: { table: ClientTable; dealDelays: number[] }) {
  const cards = table.dealer.cards;
  const revealed = table.dealer.revealed;
  const shown: Array<Card | "hidden"> = revealed
    ? cards
    : cards.length > 0
      ? [cards[0], "hidden"]
      : [];
  const total = handValue(cards);
  const note = revealed
    ? total > 21
      ? `battı · ${total}`
      : cards.length === 2 && total === 21
        ? "blackjack"
        : isSoft(cards)
          ? `yumuşak ${total}`
          : `durdu · ${total}`
    : cards.length > 0
      ? `açık kart ${handValue([cards[0]])}`
      : "bekliyor";

  return (
    <section className="dealer arden-dealer" aria-label="Krupiye">
      <div className="dealer__identity">
        <span className="avatar avatar--dealer" aria-hidden="true">K</span>
        <span className="dealer__name">
          <strong>Krupiye</strong>
          <small>{note}</small>
        </span>
      </div>
      <div className="dealer__cards dealer-hand" role="group" aria-label="Krupiyenin kartları">
        {shown.map((face, index) => (
          <CardView
            key={`dealer-${index}`}
            card={face}
            className={`playing-card--dealer deal-card${index === 1 && revealed ? " card-reveal" : ""}`}
            style={{ "--deal-delay": `${dealDelays[index] ?? 0}ms` } as CSSProperties}
          />
        ))}
      </div>
    </section>
  );
}

function seatLayout(players: PublicPlayer[], ownId: string): Array<{ player: PublicPlayer; slot: SeatSlot }> {
  const ownIndex = Math.max(0, players.findIndex((player) => player.id === ownId));
  const rotated = [...players.slice(ownIndex), ...players.slice(0, ownIndex)];
  const own = rotated[0];
  const others = rotated.slice(1);
  const slots: SeatSlot[] =
    others.length >= 3 ? ["left", "right", "lower-right"] : others.length === 2 ? ["left", "right"] : ["left"];

  return [
    ...others.map((player, index) => ({ player, slot: slots[index] ?? "right" })),
    { player: own, slot: others.length >= 3 ? "bottom-left" : "bottom" },
  ];
}

function OverPanel({ table, socket, onLeave }: { table: ClientTable; socket: GameSocket; onLeave: () => void }) {
  const winner = table.players.find((player) => player.id === table.winner);
  const ranking = [...table.players].sort((a, b) => b.chips - a.chips);

  return (
    <>
      <div className="bet-summary over-summary">
        <span className="turn-dot" aria-hidden="true" />
        <div className="bet-summary__copy">
          <p className="bet-summary__turn">Oyun bitti</p>
          <p className="bet-summary__stake">
            {winner ? <strong>{winner.name} kazandı</strong> : <strong>Berabere</strong>}
          </p>
        </div>
      </div>
      <div className="over-ranking" aria-label="Final sıralaması">
        {ranking.map((player, index) => (
          <div className="over-ranking__row" key={player.id}>
            <span>{index + 1}.</span>
            <strong>{player.name}</strong>
            <span>{formatChips(player.chips)} jeton</span>
            <b>{signedChips(playerNet(player))}</b>
          </div>
        ))}
      </div>
      <div className="action-group over-actions">
        <button type="button" className="btn btn--primary" onClick={() => socket.emit("restart")}>
          Yeniden oyna
        </button>
        <button type="button" className="btn btn--secondary" onClick={() => socket.emit("toLobby")}>
          Lobiye dön
        </button>
        <button type="button" className="btn btn--ghost" onClick={onLeave}>
          Masadan ayrıl
        </button>
      </div>
    </>
  );
}

export function GameTable({ table, ownId, socket, connected, muted, onToggleMute, volume, onVolumeChange, onLeave }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [actionsPos, setActionsPos] = useState<{ left: number; top: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const own = table.players.find((player) => player.id === ownId);
  const dealDelays = useDealDelays(table);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const ownHandsKey = own?.hands.map((hand) => hand.cards.length).join("+") ?? "";
  useLayoutEffect(() => {
    if (table.phase !== "playing") {
      setActionsPos(null);
      return;
    }
    const update = () => {
      const root = rootRef.current;
      const popup = actionsRef.current;
      const anchor = root?.querySelector<HTMLElement>(".player--self .player__hands") ?? root?.querySelector<HTMLElement>(".player--self");
      if (!popup || !anchor) return;
      const rect = anchor.getBoundingClientRect();
      const gap = 16;
      const left = Math.max(12, Math.min(rect.right + gap, window.innerWidth - popup.offsetWidth - 12));
      const top = Math.max(12, Math.min(rect.top + rect.height / 2 - popup.offsetHeight / 2, window.innerHeight - popup.offsetHeight - 12));
      setActionsPos((previous) => (previous && Math.abs(previous.left - left) < 0.5 && Math.abs(previous.top - top) < 0.5 ? previous : { left, top }));
    };
    update();
    const observer = new ResizeObserver(update);
    if (rootRef.current) observer.observe(rootRef.current);
    if (actionsRef.current) observer.observe(actionsRef.current);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [table.phase, table.round, table.players.length, ownHandsKey]);

  if (!own) {
    return (
      <div className="arden-game-shell">
        <main className="boot">
          <div className="boot-panel arden-empty-panel">
            <span className="brand-mark" aria-hidden="true">A</span>
            <h1>Masaya dönülüyor…</h1>
            <p className="muted">Masa bilgisi güncelleniyor.</p>
          </div>
        </main>
      </div>
    );
  }

  const layout = seatLayout(table.players, ownId);
  const confirmAction = (message: string, action: () => void) => {
    if (window.confirm(message)) {
      action();
      setMenuOpen(false);
    }
  };

  const panel =
    table.phase === "insurance" ? (
      <InsurancePanel table={table} own={own} socket={socket} connected={connected} />
    ) : table.phase === "playing" ? (
      <Actions table={table} own={own} socket={socket} connected={connected} />
    ) : table.phase === "settled" ? (
      <Results table={table} own={own} socket={socket} connected={connected} />
    ) : table.phase === "over" ? (
      <OverPanel table={table} socket={socket} onLeave={onLeave} />
    ) : (
      <p className="form-note">Lobiye dönülüyor…</p>
    );

  const popupLabel =
    table.phase === "insurance"
      ? "Sigorta kararı"
      : table.phase === "playing"
        ? "Oyun aksiyonları"
        : table.phase === "settled"
          ? "El sonucu"
          : table.phase === "over"
            ? "Oyun sonucu"
            : null;

  return (
    <div ref={rootRef} className={`app-shell arden-game-shell game-${table.phase}`}>
      <button
        type="button"
        className="icon-button game-menu-button"
        onClick={() => setMenuOpen(true)}
        aria-label="Masa seçenekleri"
        aria-haspopup="dialog"
      >
        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M5 7h14M5 12h14M5 17h14" />
        </svg>
      </button>

      <main className="arena arden-arena">
        <section className="table-stage arden-table-stage" id="oyun-alani" aria-label="Blackjack masası">
          <div className="stage-backdrop" aria-hidden="true">
            <div className="stage-orbit stage-orbit--outer" />
            <div className="stage-orbit stage-orbit--inner" />
            <div className="stage-glow" />
          </div>

          <div className="stage-meta arden-stage-meta">
            <p className="stage-meta__variant">
              <span className="stage-meta__pip" aria-hidden="true">♠</span>
              Blackjack <span className="stage-meta__sep" aria-hidden="true">·</span> 6 deste
              {table.settings.mode === "power" && (
                <> <span className="stage-meta__sep">·</span> ✦ Güç</>
              )}
            </p>
            <div className="stage-runtime">
              <span className={`phase-pill design-phase phase-${table.phase}`}>{PHASE_LABEL[table.phase]}</span>
              <Countdown deadline={table.deadline} total={phaseTotal(table.phase)} />
              <p className="stage-meta__limit">
                Limit <strong>{formatChips(table.settings.minBet)}–{formatChips(table.settings.maxBet)} jeton</strong>
              </p>
            </div>
          </div>

          <div className="table-scene arden-table-scene" data-players={table.players.length} role="group" aria-label="Krupiye ve oyuncular">
            <div className="table-frame" aria-hidden="true" />
            <div className="table-felt" aria-hidden="true">
              <div className="felt-ring" />
              <div className="felt-inlay">
                <span className="felt-inlay__flourish" />
                <p className="felt-inlay__brand">ARDEN</p>
                <p className="felt-inlay__rules">Blackjack <span>·</span> 3'e 2 öder</p>
                <span className="felt-inlay__flourish felt-inlay__flourish--low" />
              </div>
            </div>

            <DealerArea table={table} dealDelays={dealDelays.dealer} />

            {layout.map(({ player, slot }) => (
              <Seat
                key={player.id}
                player={player}
                ownId={ownId}
                phase={table.phase}
                round={table.round}
                slot={slot}
                power={table.settings.mode === "power"}
                dealDelays={dealDelays.players.get(player.id) ?? []}
              />
            ))}
          </div>

        </section>
      </main>

      <div className="game-dock">
        <section className="game-chat" aria-label="Masa sohbeti">
          <Chat table={table} ownId={ownId} socket={socket} connected={connected} />
        </section>
        <PowerShop table={table} own={own} socket={socket} connected={connected} />
      </div>

      {table.phase === "betting" && (
        <div className="center-popup" role="dialog" aria-label="Bahsini seç">
          <div className="center-popup__panel">
            <BetPanel table={table} own={own} socket={socket} connected={connected} />
          </div>
        </div>
      )}

      {popupLabel && (
        <div
          ref={actionsRef}
          className={`center-popup turn-popup${table.phase === "settled" || table.phase === "over" ? " result-popup" : ""}${table.phase === "playing" ? ` action-popup${actionsPos ? " action-popup--ready" : ""}` : ""}`}
          style={table.phase === "playing" && actionsPos ? { left: actionsPos.left, top: actionsPos.top } : undefined}
          role="dialog"
          aria-label={popupLabel}
        >
          <div className="center-popup__panel">
            {table.phase === "playing" && table.deckPreview && table.deckPreview.length > 0 && (
              <div className="deck-preview" role="status" aria-label="Deste Gözcüsü: sıradaki kartlar">
                <span className="deck-preview-label">Deste sırası</span>
                {table.deckPreview.map((card, index) => (
                  <span
                    className={`deck-preview-card${card.suit === "h" || card.suit === "d" ? " deck-preview-red" : ""}`}
                    key={`${card.rank}-${card.suit}-${index}`}
                    title={cardLabel(card)}
                  >
                    {card.rank}
                    {({ s: "♠", h: "♥", d: "♦", c: "♣" } as const)[card.suit]}
                  </span>
                ))}
              </div>
            )}
            {panel}
          </div>
        </div>
      )}

      {menuOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setMenuOpen(false);
          }}
        >
          <div className="modal-panel arden-modal-panel" role="dialog" aria-modal="true" aria-labelledby="menu-title">
            <div className="modal-head">
              <div>
                <p className="modal-eyebrow">Masa {table.code}</p>
                <h2 id="menu-title">Masa seçenekleri</h2>
              </div>
              <button type="button" className="icon-button" onClick={() => setMenuOpen(false)} aria-label="Menüyü kapat">
                <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
            <div className="menu-actions">
              <label className="volume-control">
                <span className="volume-control__head">
                  <span>Ses seviyesi</span>
                  <output>{volume}%</output>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={volume}
                  onChange={(event) => onVolumeChange(Number(event.target.value))}
                />
              </label>
              <button type="button" className="btn btn--secondary" onClick={onToggleMute}>
                {muted ? "Sesi aç" : "Sesi kapat"}
              </button>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => confirmAction("Yeni oyun başlasın ve tüm jetonlar sıfırlansın mı?", () => socket.emit("restart"))}
              >
                Yeni oyun
              </button>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => confirmAction("Lobiye dönülsün mü? Eller ve jetonlar sıfırlanır.", () => socket.emit("toLobby"))}
              >
                Lobiye dön
              </button>
              <button
                type="button"
                className="btn btn--secondary"
                disabled={!connected || table.phase === "over"}
                onClick={() => confirmAction("Oyun bitsin mi? Kazanan jetona göre belirlenir.", () => socket.emit("endGame"))}
              >
                Oyunu bitir
              </button>
              <button type="button" className="btn btn--danger" onClick={onLeave}>
                Masadan ayrıl
              </button>
            </div>
            <p className="form-note">Menüdeki işlemler tüm oyuncuları etkiler.</p>
          </div>
        </div>
      )}
    </div>
  );
}
