"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

type Status = "idle" | "playing" | "paused";
type Chunk = { text: string; block: HTMLElement };

const READ_RATE = 0.94;
const MAX_CHUNK = 220;

// Voices differ per browser and OS, so this is a ranked wish list: warm, unhurried
// voices first (Edge's neural voices, Apple's Premium/Enhanced Siri-era voices,
// Chrome's Google voices), then the older system voices. Matched by name prefix.
const PREFERRED_VOICES = [
  "Microsoft Ava Online",
  "Microsoft Emma Online",
  "Microsoft Jenny Online",
  "Microsoft Aria Online",
  "Microsoft Sonia Online",
  "Microsoft Libby Online",
  "Ava (Premium)",
  "Zoe (Premium)",
  "Serena (Premium)",
  "Ava (Enhanced)",
  "Zoe (Enhanced)",
  "Serena (Enhanced)",
  "Samantha (Enhanced)",
  "Google UK English Female",
  "Google US English",
  "Ava",
  "Zoe",
  "Serena",
  "Allison",
  "Susan",
  "Samantha",
  "Karen",
  "Moira",
  "Tessa",
  "Microsoft Hazel",
  "Microsoft Zira",
];

function pickVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const english = voices.filter((v) => v.lang.toLowerCase().startsWith("en"));
  for (const name of PREFERRED_VOICES) {
    const hit = english.find((v) => v.name.toLowerCase().startsWith(name.toLowerCase()));
    if (hit) return hit;
  }
  return english.find((v) => v.default) ?? english[0] ?? null;
}

// Spellings that read fine but sound wrong.
const SPOKEN: [RegExp, string][] = [
  [/\bTL;DR\b/g, "T L D R"],
  [/re:Invent/g, "re Invent"],
  [/\s·\s/g, ", "],
  [/\s+/g, " "],
];

function speakable(el: HTMLElement): string {
  const copy = el.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("ul, ol, pre, table, img, sup").forEach((n) => n.remove());
  let text = copy.textContent ?? "";
  for (const [pattern, replacement] of SPOKEN) text = text.replace(pattern, replacement);
  text = text.trim();
  // A heading with no closing punctuation runs straight into the next sentence.
  if (text && /^H\d$/.test(el.tagName) && !/[.!?:]$/.test(text)) text += ".";
  return text;
}

function pack(parts: string[]): string[] {
  const out: string[] = [];
  for (const part of parts) {
    const last = out[out.length - 1];
    if (last !== undefined && last.length + 1 + part.length <= MAX_CHUNK) out[out.length - 1] = `${last} ${part}`;
    else out.push(part);
  }
  return out;
}

// One utterance per sentence: Chrome's network voices go silent on utterances
// longer than ~15s, and short chunks make pause/resume land on a sentence start.
function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?]["'”’)\]]?)\s+/)
    .flatMap((s) => (s.length <= MAX_CHUNK ? [s] : pack(s.split(/(?<=[,;:])\s+/))))
    .flatMap((s) => (s.length <= MAX_CHUNK ? [s] : pack(s.split(" "))))
    .filter((s) => /\w/.test(s));
}

function collectChunks(): Chunk[] {
  const chunks: Chunk[] = [];
  const title = document.querySelector<HTMLElement>(".postTitle");
  if (title) chunks.push({ text: speakable(title), block: title });

  const body = document.querySelector<HTMLElement>(".postBody");
  if (!body) return chunks;
  body.querySelectorAll<HTMLElement>("h2, h3, h4, p, li").forEach((block) => {
    if (block.closest("pre, table")) return;
    if (block.tagName === "LI" && block.querySelector(":scope > p")) return; // its <p>s are read instead
    for (const text of sentences(speakable(block))) chunks.push({ text, block });
  });
  return chunks;
}

function inView(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  return r.top >= 60 && r.bottom <= window.innerHeight - 110;
}

class Narrator {
  status: Status = "idle";
  private chunks: Chunk[] = [];
  private index = 0;
  private run = 0;
  private voice: SpeechSynthesisVoice | null = null;
  // Held so Chrome can't garbage-collect a live utterance and drop its onend.
  private utterance: SpeechSynthesisUtterance | null = null;
  private lit: HTMLElement | null = null;

  constructor(private emit: (status: Status, progress: number) => void) {}

  loadVoice = () => {
    const voice = pickVoice(window.speechSynthesis.getVoices());
    if (voice) this.voice = voice;
  };

  play() {
    if (this.status === "playing") return;
    if (this.status === "idle") {
      this.chunks = collectChunks();
      this.index = 0;
      if (!this.voice) this.loadVoice();
    }
    if (!this.chunks.length) return;
    const synth = window.speechSynthesis;
    if (synth.paused) synth.resume();
    if (synth.speaking || synth.pending) synth.cancel();
    this.speak(this.index);
  }

  // Pause is cancel-and-remember rather than speechSynthesis.pause(), which is
  // unreliable on Android and drops queued speech on some desktop voices.
  pause() {
    if (this.status !== "playing") return;
    this.run++;
    window.speechSynthesis.cancel();
    this.set("paused");
  }

  stop() {
    this.run++;
    window.speechSynthesis.cancel();
    this.index = 0;
    this.mark(null);
    this.set("idle", 0);
  }

  // Back restarts the current paragraph, or goes to the previous one when already
  // at its start. Forward jumps to the next paragraph.
  skip(direction: -1 | 1) {
    if (this.status === "idle" || !this.chunks.length) return;
    const block = this.chunks[this.index].block;
    let i = this.index;
    if (direction === 1) {
      while (i < this.chunks.length && this.chunks[i].block === block) i++;
    } else {
      const start = this.chunks.findIndex((c) => c.block === block);
      i = start;
      if (this.index === start && start > 0) {
        const prev = this.chunks[start - 1].block;
        i = this.chunks.findIndex((c) => c.block === prev);
      }
    }
    this.run++;
    window.speechSynthesis.cancel();
    if (this.status === "paused") {
      this.index = Math.min(i, this.chunks.length - 1);
      this.mark(this.chunks[this.index].block);
      this.set("paused");
    } else {
      this.speak(i);
    }
  }

  dispose() {
    this.run++;
    window.speechSynthesis.cancel();
    this.mark(null);
  }

  private speak(i: number) {
    const token = ++this.run;
    if (i >= this.chunks.length) {
      this.stop();
      return;
    }
    this.index = i;
    const chunk = this.chunks[i];
    this.mark(chunk.block);

    const u = new SpeechSynthesisUtterance(chunk.text);
    if (this.voice) {
      u.voice = this.voice;
      u.lang = this.voice.lang;
    } else {
      u.lang = "en-US";
    }
    u.rate = READ_RATE;
    u.onend = () => {
      if (token === this.run) this.speak(i + 1);
    };
    u.onerror = (e) => {
      if (token !== this.run || e.error === "interrupted" || e.error === "canceled") return;
      this.stop();
    };
    this.utterance = u;
    window.speechSynthesis.speak(u);
    this.set("playing");
  }

  private mark(el: HTMLElement | null) {
    if (el === this.lit) return;
    // Follow along only if the reader was following along: if they scrolled away
    // from the paragraph being read, don't yank them back.
    const following = !this.lit || inView(this.lit);
    this.lit?.classList.remove("isReading");
    this.lit = el;
    if (!el) return;
    el.classList.add("isReading");
    if (following && !inView(el)) {
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
    }
  }

  private set(status: Status, progress = this.chunks.length ? this.index / this.chunks.length : 0) {
    this.status = status;
    this.emit(status, progress);
  }
}

const noSubscribe = () => () => {};
const canSpeak = () => "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";

export default function ReadAloud({ minutes }: { minutes: number }) {
  const supported = useSyncExternalStore(noSubscribe, canSpeak, () => false);
  const [status, setStatus] = useState<Status>("idle");
  const [progress, setProgress] = useState(0);
  const [narrator] = useState(
    () =>
      new Narrator((s, p) => {
        setStatus(s);
        setProgress(p);
      }),
  );

  useEffect(() => {
    if (!supported) return;
    const synth = window.speechSynthesis;
    // Speech from a previous page can outlive client-side navigation.
    synth.cancel();
    narrator.loadVoice();
    synth.addEventListener("voiceschanged", narrator.loadVoice);
    const halt = () => narrator.dispose();
    window.addEventListener("pagehide", halt);
    return () => {
      synth.removeEventListener("voiceschanged", narrator.loadVoice);
      window.removeEventListener("pagehide", halt);
      narrator.dispose();
    };
  }, [supported, narrator]);

  if (!supported) return null;

  const toggle = () => (status === "playing" ? narrator.pause() : narrator.play());
  const active = status !== "idle";

  return (
    <>
      <button type="button" className="listenButton" onClick={toggle} aria-pressed={status === "playing"}>
        {status === "playing" ? <PauseIcon /> : <SpeakerIcon />}
        <span>
          {status === "playing" ? "pause" : status === "paused" ? "resume" : `listen · ${minutes} min`}
        </span>
      </button>

      {active && (
        <div className="listenDock" role="region" aria-label="Read aloud">
          <button type="button" className="dockBtn" onClick={() => narrator.skip(-1)} aria-label="Previous paragraph">
            <BackIcon />
          </button>
          <button
            type="button"
            className="dockBtn primary"
            onClick={toggle}
            aria-label={status === "playing" ? "Pause" : "Resume"}
          >
            {status === "playing" ? <PauseIcon /> : <PlayIcon />}
          </button>
          <button type="button" className="dockBtn" onClick={() => narrator.skip(1)} aria-label="Next paragraph">
            <ForwardIcon />
          </button>
          <div className="dockMeta">
            <span className="dockLabel" aria-live="polite">
              {status === "playing" ? "reading aloud" : "paused"}
            </span>
            <span className="dockTrack" aria-hidden="true">
              <span className="dockFill" style={{ transform: `scaleX(${progress})` }} />
            </span>
          </div>
          <button type="button" className="dockBtn" onClick={() => narrator.stop()} aria-label="Stop reading">
            <StopIcon />
          </button>
        </div>
      )}
    </>
  );
}

const iconProps = {
  width: 16,
  height: 16,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

function SpeakerIcon() {
  return (
    <svg {...iconProps}>
      <path d="M11 5 6 9H3v6h3l5 4V5z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
      <path d="M18.5 5.5a9 9 0 0 1 0 13" />
    </svg>
  );
}
function PlayIcon() {
  return (
    <svg {...iconProps} fill="currentColor" stroke="none">
      <path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5z" />
    </svg>
  );
}
function PauseIcon() {
  return (
    <svg {...iconProps} fill="currentColor" stroke="none">
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </svg>
  );
}
function StopIcon() {
  return (
    <svg {...iconProps} fill="currentColor" stroke="none">
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  );
}
function BackIcon() {
  return (
    <svg {...iconProps}>
      <path d="M11 17 6 12l5-5" />
      <path d="M18 17l-5-5 5-5" />
    </svg>
  );
}
function ForwardIcon() {
  return (
    <svg {...iconProps}>
      <path d="m13 17 5-5-5-5" />
      <path d="m6 17 5-5-5-5" />
    </svg>
  );
}
