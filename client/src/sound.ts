/** Kartların masaya sırayla kayma aralığı; görsel animasyon ve dağıtım sesi aynı ritmi kullanır. */
export const DEAL_STAGGER_MS = 320;

let context: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let master: GainNode | null = null;
let muted = readMuted();

const VOLUME_KEY = "blackjack.volume";
const MAX_GAIN = 4;
export const DEFAULT_VOLUME = 75;
let volume = readVolume();

function readMuted(): boolean {
  try {
    return localStorage.getItem("blackjack.muted") === "1";
  } catch {
    return false;
  }
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(value: boolean): void {
  muted = value;
  try {
    localStorage.setItem("blackjack.muted", value ? "1" : "0");
  } catch {
    // private mode
  }
  if (!value) initAudio();
}

function readVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_KEY);
    if (raw === null) return DEFAULT_VOLUME;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? Math.min(100, Math.max(0, Math.round(parsed))) : DEFAULT_VOLUME;
  } catch {
    return DEFAULT_VOLUME;
  }
}

export function getVolume(): number {
  return volume;
}

export function setVolume(value: number): void {
  volume = Math.min(100, Math.max(0, Math.round(value)));
  try {
    localStorage.setItem(VOLUME_KEY, String(volume));
  } catch {
    // private mode
  }
  if (master && context) master.gain.setTargetAtTime((volume / 100) * MAX_GAIN, context.currentTime, 0.015);
  if (volume > 0) initAudio();
}

export function initAudio(): void {
  if (typeof window === "undefined") return;
  if (!context) {
    const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    context = new AudioCtor();
    master = context.createGain();
    // Varsayılan %75 = eski sesin 3 katı; kaydırıcı 0-100 arası (0-4x) ayarlar.
    master.gain.value = (volume / 100) * MAX_GAIN;
    master.connect(context.destination);
  }
  if (context.state === "suspended") void context.resume();
}

function tone(
  at: number,
  frequency: number,
  duration: number,
  type: OscillatorType,
  volume: number,
  endFrequency: number = frequency,
): void {
  if (!context || !master) return;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, at);
  if (endFrequency !== frequency) oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), at + duration);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  oscillator.connect(gain);
  gain.connect(master);
  oscillator.start(at);
  oscillator.stop(at + duration + 0.03);
}

/** Kart sürtünmesi, fiş tıkırtısı gibi kısa gürültü katmanları. */
function noise(at: number, duration: number, volume: number, frequency: number, q = 1): void {
  if (!context || !master) return;
  if (!noiseBuffer) {
    const length = Math.ceil(context.sampleRate * 0.4);
    noiseBuffer = context.createBuffer(1, length, context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) data[index] = Math.random() * 2 - 1;
  }
  const source = context.createBufferSource();
  source.buffer = noiseBuffer;
  const filter = context.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(frequency, at);
  filter.Q.setValueAtTime(q, at);
  const gain = context.createGain();
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  source.start(at);
  source.stop(at + duration + 0.02);
}

function arpeggio(at: number, frequencies: number[], step: number, duration: number, type: OscillatorType, volume: number): void {
  frequencies.forEach((frequency, index) => tone(at + index * step, frequency, duration, type, volume));
}

export type SoundName =
  | "click"
  | "chip"
  | "ready"
  | "round"
  | "deal"
  | "flip"
  | "turn"
  | "hit"
  | "stand"
  | "double"
  | "split"
  | "bust"
  | "insurance"
  | "prompt"
  | "power"
  | "shuffle"
  | "buyPower"
  | "win"
  | "blackjack"
  | "push"
  | "lose"
  | "error"
  | "chat";

export function playSound(name: SoundName): void {
  if (muted || !context || context.state !== "running") return;
  const at = context.currentTime;
  if (name === "click") {
    tone(at, 520, 0.055, "sine", 0.022);
    noise(at, 0.018, 0.012, 2800, 1.5);
  } else if (name === "chip") {
    noise(at, 0.025, 0.055, 2400, 2.5);
    tone(at, 1250, 0.035, "triangle", 0.018);
    noise(at + 0.045, 0.03, 0.038, 3100, 2.5);
    tone(at + 0.045, 1550, 0.035, "triangle", 0.012);
  } else if (name === "ready") {
    tone(at, 523.25, 0.11, "sine", 0.028);
    tone(at + 0.085, 659.25, 0.15, "sine", 0.026);
  } else if (name === "round") {
    arpeggio(at, [392, 523.25, 659.25], 0.07, 0.16, "triangle", 0.024);
    noise(at, 0.09, 0.02, 2000, 1.2);
  } else if (name === "deal") {
    noise(at, 0.085, 0.032, 1700, 0.9);
    tone(at + 0.015, 280, 0.07, "triangle", 0.03);
    tone(at + 0.07, 420, 0.08, "triangle", 0.024);
  } else if (name === "flip") {
    noise(at, 0.07, 0.036, 2500, 1.2);
    tone(at + 0.04, 700, 0.06, "triangle", 0.02);
  } else if (name === "turn") {
    tone(at, 659.25, 0.13, "triangle", 0.028);
    tone(at, 1318.51, 0.09, "sine", 0.012);
    tone(at + 0.11, 880, 0.18, "triangle", 0.03);
  } else if (name === "hit") {
    noise(at, 0.075, 0.035, 1500, 1.1);
    tone(at, 190, 0.06, "triangle", 0.022, 150);
  } else if (name === "stand") {
    tone(at, 150, 0.14, "sine", 0.04, 88);
    noise(at, 0.035, 0.018, 420, 1);
  } else if (name === "double") {
    tone(at, 523.25, 0.07, "triangle", 0.03);
    tone(at + 0.07, 783.99, 0.11, "triangle", 0.032);
    noise(at, 0.025, 0.04, 2600, 2.2);
    noise(at + 0.06, 0.025, 0.035, 3100, 2.2);
  } else if (name === "split") {
    noise(at, 0.06, 0.034, 1900, 1.1);
    tone(at + 0.03, 330, 0.055, "triangle", 0.026);
    noise(at + 0.11, 0.06, 0.032, 2400, 1.1);
    tone(at + 0.14, 494, 0.075, "triangle", 0.024);
  } else if (name === "bust") {
    tone(at, 220, 0.2, "sawtooth", 0.022, 110);
    tone(at + 0.1, 145, 0.30, "triangle", 0.036, 68);
    noise(at, 0.05, 0.02, 380, 1);
  } else if (name === "insurance") {
    tone(at, 880, 0.08, "triangle", 0.028);
    tone(at + 0.07, 1174.66, 0.13, "triangle", 0.028);
    noise(at, 0.025, 0.028, 3200, 2);
  } else if (name === "prompt") {
    tone(at, 987.77, 0.1, "triangle", 0.026);
    tone(at + 0.085, 987.77, 0.12, "triangle", 0.022);
  } else if (name === "power") {
    arpeggio(at, [523.25, 659.25, 783.99, 1046.5], 0.048, 0.16, "triangle", 0.024);
    noise(at + 0.12, 0.16, 0.014, 5200, 1.8);
  } else if (name === "shuffle") {
    for (let index = 0; index < 6; index += 1) {
      noise(at + index * 0.045, 0.045, 0.032 - index * 0.003, 2000 + index * 220, 1.6);
    }
    tone(at + 0.26, 392, 0.12, "triangle", 0.02);
  } else if (name === "buyPower") {
    noise(at, 0.025, 0.04, 2800, 2.2);
    tone(at, 987.77, 0.08, "triangle", 0.028);
    tone(at + 0.06, 1318.51, 0.14, "triangle", 0.028);
  } else if (name === "win") {
    arpeggio(at, [523.25, 659.25, 783.99, 1046.5], 0.08, 0.2, "sine", 0.034);
    noise(at + 0.24, 0.18, 0.012, 6000, 1.4);
    tone(at + 0.24, 1567.98, 0.16, "triangle", 0.018);
  } else if (name === "blackjack") {
    arpeggio(at, [659.25, 783.99, 987.77, 1318.51, 1567.98], 0.07, 0.24, "triangle", 0.034);
    arpeggio(at + 0.3, [1046.5, 1318.51, 1567.98], 0.05, 0.32, "sine", 0.024);
  } else if (name === "push") {
    tone(at, 440, 0.13, "sine", 0.026);
    tone(at + 0.13, 440, 0.16, "sine", 0.02);
  } else if (name === "lose") {
    tone(at, 220, 0.16, "sine", 0.03);
    tone(at + 0.12, 174.61, 0.22, "sine", 0.028);
    tone(at + 0.25, 130.81, 0.28, "triangle", 0.022);
  } else if (name === "error") {
    tone(at, 160, 0.18, "square", 0.02);
    tone(at + 0.08, 130, 0.16, "square", 0.014);
  } else if (name === "chat") {
    tone(at, 880, 0.05, "sine", 0.018);
    tone(at + 0.045, 1108.73, 0.07, "sine", 0.012);
  }
}
