// The sounds of the game: no music, only the noises
// of the cave, of the match and of the buttons. The browser makes them (Web Audio API), so
// there is no file to download and none to license. The player turns them
// off in the menu; the choice stays on the device. Browsers play nothing
// before a first touch or click: unlockSound starts the audio then.

export type Sound =
  | "tap" // a tap on the crystal
  | "tapPop" // the same, with a tap sound of the shop: only its owner hears it
  | "tapCoin"
  | "tapBell"
  | "tapCrunch"
  | "hit" // a tap on an intruder or the troll
  | "chased" // an intruder chased out
  | "build" // a building of mine, built or upgraded
  | "launch" // an attack of mine on its way
  | "incoming" // an attack on its way to me
  | "rats"
  | "raid"
  | "trap"
  | "caveIn"
  | "blocked" // a raid stopped by a shield, a convoy intercepted
  | "hero"
  | "trollUp"
  | "trollDown"
  | "tick" // the last seconds of the countdown
  | "go"
  | "end"
  | "win"
  | "lose"
  | "hover" // the pointer comes onto a button (with a mouse only)
  | "press" // a button pressed
  | "tab" // a tab or a choice among several
  | "back" // back, close, not now
  | "buy" // a purchase made
  | "nope"; // an action refused

const storageKey = "kingofthemine.sound";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let ambience: { stop: () => void } | null = null;
let white: AudioBuffer | null = null;
let brown: AudioBuffer | null = null;
const lastPlayed = new Map<Sound, number>();
const listeners = new Set<(on: boolean) => void>();

/** Whether the player wants sound; on until they turn it off. */
export function soundOn(): boolean {
  try {
    return localStorage.getItem(storageKey) !== "off";
  } catch {
    return true;
  }
}

/** Turns the sound on or off, and remembers it on the device. */
export function setSoundOn(on: boolean) {
  try {
    localStorage.setItem(storageKey, on ? "on" : "off");
  } catch {
    // A private window: the choice lasts until the page closes.
  }
  if (ctx && master) master.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.05);
  if (on) startAmbience();
  else stopAmbience();
  for (const listener of listeners) listener(on);
}

/** Calls l when the sound is turned on or off; returns what stops it. */
export function onSoundChange(listener: (on: boolean) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Starts the audio, on a touch or a click. Cheap to call again. */
export function unlockSound() {
  if (typeof window === "undefined") return;
  const AC =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  if (!ctx) {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = soundOn() ? 1 : 0;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended" && !document.hidden) void ctx.resume();
  if (soundOn()) startAmbience();
}

/** Listens for the first touches and for the page being hidden: no sound plays in a tab out of sight. */
export function installSound() {
  addEventListener("pointerdown", unlockSound, { passive: true });
  addEventListener("keydown", unlockSound);
  document.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend();
    else void ctx.resume();
  });
  installButtonSounds();
}

/**
 * The buttons' sounds, for the whole app at once: a tick when a mouse comes
 * onto a button, a soft knock when one is pressed, by touch, click or key.
 * Tabs and choices flick, back and close knock lower. A button with
 * data-quiet, or inside one, keeps its own sound (the shop's crystal to tap);
 * the arena's taps go to its canvas, not to a button, so they stay apart.
 */
function installButtonSounds() {
  const mouse = matchMedia("(hover: hover) and (pointer: fine)");
  const target = (eventTarget: EventTarget | null) => {
    const el =
      eventTarget instanceof Element
        ? eventTarget.closest("button, a[href], [role='button'], [role='tab'], [role='radio'], summary")
        : null;
    if (!el || el.closest("[data-quiet]") || el.matches(":disabled, [aria-disabled='true']")) return null;
    return el;
  };
  let hovered: Element | null = null;
  document.addEventListener("pointerover", (event) => {
    const el = event.pointerType === "mouse" && mouse.matches ? target(event.target) : null;
    if (el !== hovered && el) play("hover");
    hovered = el;
  });
  // In the capture phase, before the app handles the click: a button it disables or removes still sounds.
  document.addEventListener(
    "click",
    (event) => {
      const el = target(event.target);
      if (!el) return;
      if (el.matches("[role='tab'], [role='radio']")) play("tab");
      else if (
        el.matches(".mcard-back, .fit-cancel, button.fit-price.ghost, [aria-label^='Back'], [aria-label='Close']")
      )
        play("back");
      else play("press");
    },
    true,
  );
}

/** The tap sounds of the shop, by the variant of the "tap" decoration (Decorations). */
const tapSounds: Partial<Record<string, Sound>> = {
  pop: "tapPop",
  coin: "tapCoin",
  bell: "tapBell",
  crunch: "tapCrunch",
};

/** The sound of a tap on the crystal: the variant of the player's tap sound from the shop, or the crystal's own. */
export function tapSound(variant: string | undefined): Sound {
  return tapSounds[variant ?? ""] ?? "tap";
}

/** The shortest time between two plays of a sound, in seconds: a sound repeated faster would only make noise. */
function minGap(name: Sound): number {
  if (name.startsWith("tap") || name === "hit") return 0.035;
  if (name === "hover") return 0.04;
  return 0.09;
}

/** Plays a sound now, if the sound is on and the audio started. */
export function play(name: Sound) {
  if (!ctx || !master || ctx.state !== "running" || !soundOn()) return;
  const now = ctx.currentTime;
  if (now - (lastPlayed.get(name) ?? -1) < minGap(name)) return;
  lastPlayed.set(name, now);
  recipes[name](ctx, master, now);
}

// ── Building blocks ──

interface Tone {
  type: OscillatorType;
  freq: number;
  /** The frequency at the end, for a slide. */
  to?: number;
  at: number;
  dur: number;
  gain: number;
  /** A low-pass filter, for a rounder sound. */
  lowpass?: number;
}

function tone(audio: AudioContext, out: AudioNode, spec: Tone) {
  const osc = audio.createOscillator();
  osc.type = spec.type;
  osc.frequency.setValueAtTime(spec.freq, spec.at);
  if (spec.to) osc.frequency.exponentialRampToValueAtTime(spec.to, spec.at + spec.dur);
  const envelope = audio.createGain();
  envelope.gain.setValueAtTime(0.0001, spec.at);
  envelope.gain.exponentialRampToValueAtTime(spec.gain, spec.at + Math.min(0.01, spec.dur / 4));
  envelope.gain.exponentialRampToValueAtTime(0.0001, spec.at + spec.dur);
  let node: AudioNode = osc;
  if (spec.lowpass) {
    const filter = audio.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = spec.lowpass;
    osc.connect(filter);
    node = filter;
  }
  node.connect(envelope).connect(out);
  osc.start(spec.at);
  osc.stop(spec.at + spec.dur + 0.05);
}

interface Noise {
  at: number;
  dur: number;
  gain: number;
  filter: BiquadFilterType;
  freq: number;
  /** The filter's frequency at the end, for a sweep. */
  to?: number;
  resonance?: number;
  /** Seconds to rise, for a swell rather than a crack. */
  rise?: number;
  /** Brown noise, deeper, rather than white. */
  deep?: boolean;
}

function noise(audio: AudioContext, out: AudioNode, spec: Noise) {
  const src = audio.createBufferSource();
  src.buffer = spec.deep ? brownNoise(audio) : whiteNoise(audio);
  const filter = audio.createBiquadFilter();
  filter.type = spec.filter;
  filter.frequency.setValueAtTime(spec.freq, spec.at);
  if (spec.to) filter.frequency.exponentialRampToValueAtTime(spec.to, spec.at + spec.dur);
  filter.Q.value = spec.resonance ?? 1;
  const envelope = audio.createGain();
  envelope.gain.setValueAtTime(0.0001, spec.at);
  envelope.gain.exponentialRampToValueAtTime(spec.gain, spec.at + (spec.rise ?? 0.005));
  envelope.gain.exponentialRampToValueAtTime(0.0001, spec.at + spec.dur);
  src.connect(filter).connect(envelope).connect(out);
  src.start(spec.at, Math.random());
  src.stop(spec.at + spec.dur + 0.05);
}

function whiteNoise(audio: AudioContext): AudioBuffer {
  if (white) return white;
  white = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
  const samples = white.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  return white;
}

function brownNoise(audio: AudioContext): AudioBuffer {
  if (brown) return brown;
  brown = audio.createBuffer(1, audio.sampleRate * 4, audio.sampleRate);
  const samples = brown.getChannelData(0);
  let last = 0;
  for (let i = 0; i < samples.length; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    samples[i] = last * 3.5;
  }
  return brown;
}

const vary = (spread: number) => 1 + (Math.random() - 0.5) * spread;

// ── The sounds ──

type Recipe = (audio: AudioContext, out: AudioNode, at: number) => void;

const recipes: Record<Sound, Recipe> = {
  // A crystal struck: two bright partials, a little different each time.
  tap: (audio, out, at) => {
    const pitch = vary(0.14);
    tone(audio, out, { type: "sine", freq: 1760 * pitch, at, dur: 0.11, gain: 0.11 });
    tone(audio, out, { type: "sine", freq: 2640 * pitch, at, dur: 0.07, gain: 0.05 });
    tone(audio, out, { type: "triangle", freq: 3520 * pitch, at, dur: 0.03, gain: 0.02 });
  },
  // The tap sounds of the shop: a pop, a coin, a bell, a crunch of rock.
  tapPop: (audio, out, at) => {
    tone(audio, out, { type: "sine", freq: 260 * vary(0.12), to: 900, at, dur: 0.08, gain: 0.2 });
  },
  tapCoin: (audio, out, at) => {
    const pitch = vary(0.04);
    tone(audio, out, { type: "square", freq: 988 * pitch, at, dur: 0.06, gain: 0.05, lowpass: 5000 });
    tone(audio, out, { type: "square", freq: 1319 * pitch, at: at + 0.06, dur: 0.16, gain: 0.05, lowpass: 5000 });
  },
  tapBell: (audio, out, at) => {
    const pitch = vary(0.06);
    tone(audio, out, { type: "sine", freq: 1046 * pitch, at, dur: 0.5, gain: 0.1 });
    tone(audio, out, { type: "sine", freq: 1568 * pitch, at, dur: 0.35, gain: 0.035 });
    tone(audio, out, { type: "sine", freq: 2093 * pitch, at, dur: 0.2, gain: 0.025 });
  },
  tapCrunch: (audio, out, at) => {
    noise(audio, out, { at, dur: 0.09, gain: 0.22, filter: "bandpass", freq: 1400 * vary(0.3), resonance: 0.8 });
    tone(audio, out, { type: "square", freq: 140 * vary(0.2), at, dur: 0.05, gain: 0.04, lowpass: 800 });
  },
  // A bonk on an intruder.
  hit: (audio, out, at) => {
    tone(audio, out, { type: "sine", freq: 340 * vary(0.2), to: 140, at, dur: 0.1, gain: 0.2 });
    noise(audio, out, { at, dur: 0.03, gain: 0.07, filter: "bandpass", freq: 1800 });
  },
  // A puff of dust, and the intruder is gone.
  chased: (audio, out, at) => {
    noise(audio, out, { at, dur: 0.28, gain: 0.12, filter: "highpass", freq: 900, to: 3500 });
    tone(audio, out, { type: "sine", freq: 520, to: 1250, at, dur: 0.16, gain: 0.06 });
  },
  // Two hammer knocks.
  build: (audio, out, at) => {
    for (const offset of [0, 0.14]) {
      tone(audio, out, { type: "sine", freq: 150 * vary(0.1), to: 70, at: at + offset, dur: 0.13, gain: 0.24 });
      noise(audio, out, { at: at + offset, dur: 0.05, gain: 0.13, filter: "bandpass", freq: 950, resonance: 2 });
    }
  },
  // A whoosh down the tunnel.
  launch: (audio, out, at) => {
    noise(audio, out, {
      at,
      dur: 0.38,
      gain: 0.16,
      filter: "bandpass",
      freq: 380,
      to: 2300,
      resonance: 1.6,
      rise: 0.12,
    });
  },
  // A low horn, twice: something comes.
  incoming: (audio, out, at) => {
    tone(audio, out, { type: "sawtooth", freq: 147, at, dur: 0.22, gain: 0.07, lowpass: 650 });
    tone(audio, out, { type: "sawtooth", freq: 131, at: at + 0.26, dur: 0.3, gain: 0.07, lowpass: 600 });
  },
  // Rats chittering.
  rats: (audio, out, at) => {
    for (let i = 0; i < 6; i++)
      tone(audio, out, { type: "sine", freq: 2300 * vary(0.3), to: 1900, at: at + i * 0.045, dur: 0.03, gain: 0.045 });
  },
  // Footsteps, and a bag that clinks.
  raid: (audio, out, at) => {
    for (let i = 0; i < 3; i++)
      noise(audio, out, { at: at + i * 0.09, dur: 0.05, gain: 0.12, filter: "lowpass", freq: 650 });
    tone(audio, out, { type: "triangle", freq: 1250, to: 1050, at: at + 0.28, dur: 0.12, gain: 0.04 });
  },
  // A trap snaps shut.
  trap: (audio, out, at) => {
    noise(audio, out, { at, dur: 0.05, gain: 0.2, filter: "highpass", freq: 2200 });
    tone(audio, out, { type: "square", freq: 95, at, dur: 0.09, gain: 0.07, lowpass: 900 });
  },
  // Rocks falling: a deep rumble with cracks.
  caveIn: (audio, out, at) => {
    noise(audio, out, { at, dur: 1.4, gain: 0.32, filter: "lowpass", freq: 190, deep: true, rise: 0.05 });
    for (let i = 0; i < 5; i++)
      noise(audio, out, {
        at: at + Math.random() * 0.8,
        dur: 0.04,
        gain: 0.08,
        filter: "bandpass",
        freq: 1300 * vary(0.5),
      });
  },
  // A clang of metal.
  blocked: (audio, out, at) => {
    tone(audio, out, { type: "triangle", freq: 880, at, dur: 0.45, gain: 0.09 });
    tone(audio, out, { type: "sine", freq: 1330, at, dur: 0.3, gain: 0.04 });
    noise(audio, out, { at, dur: 0.05, gain: 0.06, filter: "bandpass", freq: 3000 });
  },
  // A shimmer of magic.
  hero: (audio, out, at) => {
    [784, 988, 1175, 1568].forEach((freq, i) => {
      tone(audio, out, { type: "sine", freq, at: at + i * 0.05, dur: 0.3, gain: 0.045 });
    });
  },
  // The troll growls up out of the tunnel.
  trollUp: (audio, out, at) => {
    tone(audio, out, { type: "sawtooth", freq: 72, to: 52, at, dur: 0.8, gain: 0.12, lowpass: 320 });
    noise(audio, out, { at, dur: 0.8, gain: 0.07, filter: "lowpass", freq: 260, deep: true, rise: 0.15 });
  },
  // The troll falls with a thud.
  trollDown: (audio, out, at) => {
    tone(audio, out, { type: "sine", freq: 95, to: 38, at, dur: 0.55, gain: 0.3 });
    noise(audio, out, { at, dur: 0.35, gain: 0.18, filter: "lowpass", freq: 320, deep: true });
  },
  // A wood block, for the last seconds before the start.
  tick: (audio, out, at) => {
    tone(audio, out, { type: "sine", freq: 1050, at, dur: 0.06, gain: 0.12 });
  },
  // A gong: the match starts.
  go: (audio, out, at) => {
    tone(audio, out, { type: "sine", freq: 220, at, dur: 1.3, gain: 0.18 });
    tone(audio, out, { type: "sine", freq: 331, at, dur: 1.0, gain: 0.07 });
    noise(audio, out, { at, dur: 0.08, gain: 0.09, filter: "bandpass", freq: 650 });
  },
  // A bell: time is up.
  end: (audio, out, at) => {
    tone(audio, out, { type: "sine", freq: 660, at, dur: 1.0, gain: 0.11 });
    tone(audio, out, { type: "sine", freq: 1320, at, dur: 0.6, gain: 0.035 });
  },
  // Gems poured out: a bright, rising chime.
  win: (audio, out, at) => {
    [523, 659, 784, 1047].forEach((freq, i) => {
      tone(audio, out, { type: "triangle", freq, at: at + i * 0.09, dur: 0.4, gain: 0.08 });
    });
    for (let i = 0; i < 8; i++)
      tone(audio, out, { type: "sine", freq: 2400 * vary(0.4), at: at + 0.35 + i * 0.05, dur: 0.06, gain: 0.03 });
  },
  // A low, falling sigh of the cave.
  lose: (audio, out, at) => {
    tone(audio, out, { type: "sine", freq: 330, at, dur: 0.45, gain: 0.09 });
    tone(audio, out, { type: "sine", freq: 247, at: at + 0.2, dur: 0.7, gain: 0.09 });
    tone(audio, out, { type: "sine", freq: 80, to: 45, at: at + 0.2, dur: 0.5, gain: 0.15 });
  },
  // The buttons: a tiny glassy tick under the mouse, quieter than anything else.
  hover: (audio, out, at) => {
    tone(audio, out, { type: "sine", freq: 2900 * vary(0.06), at, dur: 0.03, gain: 0.014 });
  },
  // A soft knock of wood: the button went down.
  press: (audio, out, at) => {
    tone(audio, out, { type: "sine", freq: 640 * vary(0.06), to: 380, at, dur: 0.07, gain: 0.09 });
    noise(audio, out, { at, dur: 0.018, gain: 0.03, filter: "bandpass", freq: 2600, resonance: 1.5 });
  },
  // A light flick, rising: another tab, another choice.
  tab: (audio, out, at) => {
    tone(audio, out, { type: "sine", freq: 900 * vary(0.05), to: 1300, at, dur: 0.045, gain: 0.05 });
  },
  // The same knock, falling: back, close.
  back: (audio, out, at) => {
    tone(audio, out, { type: "sine", freq: 560 * vary(0.05), to: 290, at, dur: 0.08, gain: 0.08 });
  },
  // Coins in the hand, and a sparkle: bought.
  buy: (audio, out, at) => {
    tone(audio, out, { type: "triangle", freq: 1319, at, dur: 0.12, gain: 0.06 });
    tone(audio, out, { type: "triangle", freq: 1760, at: at + 0.07, dur: 0.28, gain: 0.06 });
    for (let i = 0; i < 4; i++)
      tone(audio, out, { type: "sine", freq: 2600 * vary(0.3), at: at + 0.12 + i * 0.045, dur: 0.05, gain: 0.025 });
  },
  // Two low knocks, falling: that did not work.
  nope: (audio, out, at) => {
    tone(audio, out, { type: "square", freq: 196, at, dur: 0.08, gain: 0.04, lowpass: 900 });
    tone(audio, out, { type: "square", freq: 147, at: at + 0.1, dur: 0.12, gain: 0.04, lowpass: 800 });
  },
};

// ── The cave around ──

/** The ambience of the cave: wind in the tunnels, drops of water, a far rumble now and then. */
function startAmbience() {
  const audio = ctx;
  if (!audio || !master || ambience) return;
  const out = audio.createGain();
  out.gain.value = 0.0001;
  out.gain.setTargetAtTime(1, audio.currentTime, 1.5);
  out.connect(master);

  // The wind: deep noise, low-passed, swelling slowly.
  const wind = audio.createBufferSource();
  wind.buffer = brownNoise(audio);
  wind.loop = true;
  const lp = audio.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 340;
  const windGain = audio.createGain();
  windGain.gain.value = 0.05;
  const lfo = audio.createOscillator();
  lfo.frequency.value = 0.07;
  const swell = audio.createGain();
  swell.gain.value = 0.025;
  lfo.connect(swell).connect(windGain.gain);
  wind.connect(lp).connect(windGain).connect(out);
  wind.start();
  lfo.start();

  // Drops of water, with their echo.
  let dripTimer = 0;
  const drip = () => {
    if (audio.state === "running") {
      const at = audio.currentTime + 0.05;
      const freq = 850 + Math.random() * 950;
      tone(audio, out, { type: "sine", freq, to: freq * 0.45, at, dur: 0.09, gain: 0.035 });
      tone(audio, out, { type: "sine", freq, to: freq * 0.45, at: at + 0.19, dur: 0.09, gain: 0.01 });
    }
    dripTimer = window.setTimeout(drip, 1800 + Math.random() * 4500);
  };
  dripTimer = window.setTimeout(drip, 1200);

  // A far rumble, rarely.
  let rumbleTimer = 0;
  const rumble = () => {
    if (audio.state === "running")
      noise(audio, out, {
        at: audio.currentTime + 0.05,
        dur: 2.6,
        gain: 0.05,
        filter: "lowpass",
        freq: 120,
        deep: true,
        rise: 0.8,
      });
    rumbleTimer = window.setTimeout(rumble, 25_000 + Math.random() * 35_000);
  };
  rumbleTimer = window.setTimeout(rumble, 18_000);

  ambience = {
    stop: () => {
      clearTimeout(dripTimer);
      clearTimeout(rumbleTimer);
      out.gain.setTargetAtTime(0.0001, audio.currentTime, 0.25);
      window.setTimeout(() => {
        wind.stop();
        lfo.stop();
        out.disconnect();
      }, 1500);
    },
  };
}

function stopAmbience() {
  ambience?.stop();
  ambience = null;
}
