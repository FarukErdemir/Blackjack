import { useState } from "react";
import type { TableSummary } from "shared";
import { PHASE_LABEL, formatChips } from "../ui";
import { CardView } from "./Card";
import { TopBar } from "./TopBar";

type Props = {
  tables: TableSummary[];
  connected: boolean;
  everConnected: boolean;
  defaultName: string;
  onCreate: (name: string) => void;
  onJoin: (code: string, name: string) => void;
};

const PHASE_SHORT: Record<TableSummary["phase"], string> = {
  lobby: "Lobi",
  betting: "Bahis",
  insurance: "Sigorta",
  playing: "Oyun",
  settled: "Sonuç",
  over: "Bitti",
};

export function Menu({ tables, connected, everConnected, defaultName, onCreate, onJoin }: Props) {
  const [name, setName] = useState(defaultName);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  const validateName = (): string | null => {
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 16) {
      setError("İsim 1-16 karakter olmalı.");
      return null;
    }
    setError("");
    return trimmed;
  };

  const create = () => {
    const parsed = validateName();
    if (parsed) onCreate(parsed);
  };

  const join = (joinCode = code) => {
    const parsed = validateName();
    const normalized = joinCode.trim().toUpperCase();
    if (!parsed) return;
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(normalized)) {
      setError("Masa kodu 6 karakter olmalı.");
      return;
    }
    setCode(normalized);
    onJoin(normalized, parsed);
  };

  const openTables = tables.filter((table) => table.phase === "lobby" && table.players < table.capacity);

  return (
    <>
      <TopBar connected={connected} playerName={name || defaultName} meta="Sosyal blackjack" />
      <main className="menu arden-menu">
      <header className="menu-hero">
        <p className="eyebrow">Çok oyunculu · 2-4 kişi · çok masa</p>
        <h1>Blackjack</h1>
        <p className="menu-subtitle">
          Arkadaşlarınla aynı masada oyna. Altı desteli ayakkabı, krupiye 17'de durur, blackjack 3:2 öder.
        </p>
        <div className="hero-cards" aria-hidden="true">
          <CardView card={{ rank: "K", suit: "s" }} className="hero-card-0" />
          <CardView card={{ rank: "A", suit: "s" }} className="hero-card-1" />
          <CardView card="hidden" className="hero-card-2" />
        </div>
        <div className="menu-badges" aria-label="Oyun özellikleri">
          <span>6 deste</span>
          <span>3:2 blackjack</span>
          <span>Sigorta</span>
          <span>Split</span>
        </div>
      </header>

      <div className="menu-grid">
        <section className="panel menu-panel">
          <h2>Masaya otur</h2>
          <label className="field">
            <span>Adın</span>
            <input
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError("");
              }}
              maxLength={16}
              placeholder="Örn. Ada"
              autoComplete="nickname"
              autoFocus
            />
          </label>
          <button type="button" className="button button-primary button-wide" onClick={create} disabled={!connected}>
            Yeni masa kur
          </button>

          <div className="menu-divider">
            <span>veya koda katıl</span>
          </div>

          <form
            className="join-form"
            onSubmit={(event) => {
              event.preventDefault();
              join();
            }}
          >
            <label className="field">
              <span>Masa kodu</span>
              <input
                className="code-input"
                value={code}
                onChange={(event) => {
                  setCode(event.target.value.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "").slice(0, 6));
                  setError("");
                }}
                placeholder="ABC234"
                maxLength={6}
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <button type="submit" className="button button-primary" disabled={!connected}>
              Katıl
            </button>
          </form>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {!connected && (
            <p className="form-note">
              {everConnected ? "Bağlantı koptu; yeniden bağlanınca butonlar açılacak." : "Sunucuya bağlanılıyor…"}
            </p>
          )}

          <div className="rules-mini">
            <h3>Kısa kurallar</h3>
            <ul>
              <li>Her oyuncu 1000 jetonla başlar, bahis 10-500 jeton arasındadır.</li>
              <li>Blackjack 3:2 öder; krupiye 17'de durur (ayarla H17'ye alınabilir).</li>
              <li>Krupiyenin kapalı kartı, sıra çözülene kadar gizli kalır.</li>
              <li>Sigorta yalnızca krupiye A gösterdiğinde açılır.</li>
            </ul>
          </div>
        </section>

        <section className="panel menu-panel table-list-panel">
          <div className="panel-head">
            <h2>Açık masalar</h2>
            <span className="muted">{openTables.length} açık / {tables.length} toplam</span>
          </div>
          {tables.length === 0 ? (
            <div className="empty-state">
              <span className="empty-icon" aria-hidden="true">♠</span>
              <p>Henüz masa yok. İlk masayı sen kur.</p>
            </div>
          ) : (
            <div className="table-list">
              {tables.map((table) => {
                const canJoin = table.phase === "lobby" && table.players < table.capacity;
                return (
                  <article className={`table-card ${canJoin ? "joinable" : ""}`} key={table.code}>
                    <div className="table-card-main">
                      <span className="table-code">{table.code}</span>
                      {table.mode === "power" && <span className="mode-badge">✦ Güç · {table.powerMode === "deck" ? "Deste" : "Mağaza"}</span>}
                      <span className={`phase-pill phase-${table.phase}`}>{PHASE_SHORT[table.phase]}</span>
                    </div>
                    <div className="table-card-meta">
                      <span>
                        {table.players}/{table.capacity} oyuncu · {table.online} çevrimiçi
                      </span>
                      <span>
                        {formatChips(table.minBet)}–{formatChips(table.maxBet)} jeton
                      </span>
                    </div>
                    <button
                      type="button"
                      className="button button-small button-ghost"
                      onClick={() => join(table.code)}
                      disabled={!connected || !canJoin}
                    >
                      {canJoin ? "Katıl" : PHASE_LABEL[table.phase]}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <footer className="menu-footer">
        <span>Masa koduyla arkadaşlarını davet et.</span>
        <span>Tarayıcıda çalışır; kurulum gerekmez.</span>
      </footer>
      </main>
    </>
  );
}
