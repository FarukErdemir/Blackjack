import { formatChips } from "../ui";

type Props = {
  balance?: number;
  playerName?: string;
  connected: boolean;
  meta?: string;
  muted?: boolean;
  onToggleMute?: () => void;
  onChat?: () => void;
  onMenu?: () => void;
};

type IconName = "coin" | "sound" | "muted" | "chat" | "menu";

function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {name === "coin" && (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <circle cx="12" cy="12" r="5.2" />
          <path d="M12 8.2 15.1 12 12 15.8 8.9 12Z" />
        </>
      )}
      {name === "sound" && (
        <>
          <path d="M4.5 9.5h3l4-3.2v11.4l-4-3.2h-3z" fill="currentColor" stroke="none" />
          <path d="M15.2 9.2a4.2 4.2 0 0 1 0 5.6M18 6.8a7.5 7.5 0 0 1 0 10.4" />
        </>
      )}
      {name === "muted" && (
        <>
          <path d="M4.5 9.5h3l4-3.2v11.4l-4-3.2h-3z" fill="currentColor" stroke="none" />
          <path d="m16 10 4 4m0-4-4 4" />
        </>
      )}
      {name === "chat" && (
        <>
          <path d="M4.5 5.5h15v10.2H9.3L4.5 19V5.5Z" />
          <path d="M8 9.5h8M8 12.7h5" />
        </>
      )}
      {name === "menu" && <path d="M5 7h14M5 12h14M5 17h14" />}
    </svg>
  );
}

export function TopBar({
  balance,
  playerName,
  connected,
  meta,
  muted = false,
  onToggleMute,
  onChat,
  onMenu,
}: Props) {
  const initial = (playerName?.trim().charAt(0) || "A").toLocaleUpperCase("tr-TR");

  return (
    <header className="topbar arden-topbar">
      <div className="brand" aria-label="ARDEN">
        <span className="brand__seal" aria-hidden="true">A</span>
        <span className="brand__word">ARDEN</span>
      </div>

      <nav className="main-nav" aria-label="Masa bilgisi">
        <span className="nav-link nav-link--active">Masalar</span>
        {meta && <span className="nav-link arden-nav-meta">{meta}</span>}
      </nav>

      <div className="topbar__account">
        {typeof balance === "number" ? (
          <div className="wallet" role="group" aria-label={`${formatChips(balance)} jeton`}>
            <Icon name="coin" />
            <span className="wallet__amount">{formatChips(balance)}</span>
            <span className="wallet__unit">jeton</span>
          </div>
        ) : (
          <span className="connection-pill" data-online={connected}>
            <i aria-hidden="true" />
            {connected ? "Canlı" : "Bağlanıyor"}
          </span>
        )}

        {onToggleMute && (
          <button
            type="button"
            className="icon-button topbar-action"
            onClick={onToggleMute}
            aria-label={muted ? "Sesi aç" : "Sesi kapat"}
            aria-pressed={muted}
          >
            <Icon name={muted ? "muted" : "sound"} />
          </button>
        )}
        {onChat && (
          <button
            type="button"
            className="icon-button topbar-action"
            onClick={onChat}
            aria-label="Masa günlüğünü aç"
            aria-haspopup="dialog"
          >
            <Icon name="chat" />
          </button>
        )}
        {onMenu && (
          <button
            type="button"
            className="icon-button topbar-action notification-button"
            onClick={onMenu}
            aria-label="Masa menüsü"
            aria-haspopup="dialog"
          >
            <Icon name="menu" />
          </button>
        )}

        <button
          type="button"
          className="avatar avatar--selin avatar--self avatar--topbar profile-button"
          aria-label={playerName ? `Profil: ${playerName}` : "Oyuncu profili"}
          tabIndex={-1}
        >
          <span aria-hidden="true">{initial}</span>
          <span className="presence-dot" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
