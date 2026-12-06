import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { ClientTable } from "shared";
import { formatChips } from "../ui";
import type { GameSocket } from "../socket";

type Props = {
  table: ClientTable;
  ownId: string | null;
  socket: GameSocket;
  connected: boolean;
};

export function Chat({ table, ownId, socket, connected }: Props) {
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = listRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [table.log.length]);

  const nameOf = (pid?: string): string => {
    if (!pid) return "";
    return table.players.find((player) => player.id === pid)?.name ?? "Oyuncu";
  };

  const colorOf = (pid?: string): string | undefined => {
    if (!pid) return undefined;
    return table.players.find((player) => player.id === pid)?.color;
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const message = text.trim();
    if (!message) return;
    socket.emit("chat", message);
    setText("");
  };

  return (
    <div className="chat">
      <div className="chat-head">
        <h3>Masa günlüğü</h3>
        <span className="chat-count">{table.log.length}</span>
      </div>
      <div className="chat-list" ref={listRef} aria-live="polite">
        {table.log.map((entry, index) => {
          const name = nameOf(entry.pid);
          const color = colorOf(entry.pid);
          const isOwn = entry.pid === ownId;
          return (
            <div
              key={`${index}-${entry.text.slice(0, 12)}`}
              className={`chat-line ${entry.chat ? "chat-line-message" : "chat-line-system"} ${isOwn ? "chat-line-own" : ""}`}
            >
              {entry.chat ? (
                <>
                  <span className="chat-author" style={{ color }}>
                    {name}
                  </span>
                  <span className="chat-text">{entry.text}</span>
                </>
              ) : (
                <span className="chat-text">{entry.text}</span>
              )}
            </div>
          );
        })}
        {table.log.length === 0 && <p className="chat-empty">Henüz kayıt yok.</p>}
      </div>
      <div className="chat-foot">
        <div className="chat-stats">
          <span>El {table.round}</span>
          <span>Sen: {formatChips(table.players.find((player) => player.id === ownId)?.chips ?? 0)} fiş</span>
        </div>
        <form className="chat-form" onSubmit={submit}>
          <input
            className="chat-input"
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={200}
            placeholder={connected ? "Mesaj yaz…" : "Bağlantı bekleniyor…"}
            aria-label="Sohbet mesajı"
            disabled={!connected}
          />
          <button type="submit" className="button button-small" disabled={!connected || !text.trim()}>
            Gönder
          </button>
        </form>
      </div>
    </div>
  );
}