export type NoticeTone = "info" | "error" | "success";
export type Notice = { id: number; text: string; tone: NoticeTone };

type Props = {
  notice: Notice | null;
  onDismiss: () => void;
};

export default function Toast({ notice, onDismiss }: Props) {
  if (!notice) return null;
  return (
    <div className={`toast toast-${notice.tone}`} role="status" aria-live="polite" key={notice.id}>
      <span className="toast-mark" aria-hidden="true">
        {notice.tone === "error" ? "!" : notice.tone === "success" ? "✓" : "i"}
      </span>
      <span className="toast-text">{notice.text}</span>
      <button type="button" className="toast-close" onClick={onDismiss} aria-label="Bildirimi kapat">
        ×
      </button>
    </div>
  );
}
