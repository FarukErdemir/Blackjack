import { useEffect, useState } from "react";

type Props = {
  /** epoch ms deadline; null ise görünmez */
  deadline: number | null;
  /** süre çubuğu yüzdesi için faz toplam süresi (ms) */
  total?: number;
  label?: string;
};

export function Countdown({ deadline, total, label }: Props) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (deadline === null) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [deadline]);

  if (deadline === null) return null;
  const remaining = Math.max(0, deadline - now);
  const seconds = Math.ceil(remaining / 1000);
  const pct = total && total > 0 ? Math.max(0, Math.min(1, remaining / total)) : null;
  const warn = seconds <= 5;

  return (
    <div className={`countdown-wrap ${warn ? "countdown-warn-wrap" : ""}`} role="status" aria-label={`${label ?? "Kalan süre"} ${seconds} saniye`}>
      <span className={`countdown ${warn ? "countdown-warn" : ""}`} aria-live={warn ? "polite" : "off"}>
        {label ? `${label} ` : ""}
        {seconds} sn
      </span>
      {pct !== null && (
        <span className="countdown-bar" aria-hidden="true">
          <span className="countdown-bar-fill" style={{ width: `${Math.round(pct * 100)}%` }} />
        </span>
      )}
    </div>
  );
}

/** ilgili fazın toplam süresini footer için döndürür */
export function phaseTotal(phase: string): number | undefined {
  switch (phase) {
    case "betting": return 30_000;
    case "insurance": return 15_000;
    case "playing": return 45_000;
    case "settled": return 20_000;
    default: return undefined;
  }
}
