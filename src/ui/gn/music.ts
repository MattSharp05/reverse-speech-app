import type { PublicRoom } from '../../net/gnProtocol';
import type { GameId } from '../../platform/module';
import { isMuted } from './sound';

/**
 * Game Night's soundtrack, played by whoever hosts (the TV, or the host's phone in phones-only
 * rooms). Every game has its own two tracks: a steady one while people write, draw or pick, and
 * a livelier one for voting and playbacks. When a timer runs low the music cuts to a fast
 * "hurry" track with a tick on each second; at zero it stops dead on a hit. Why: see
 * docs/music.md. Files in `public/music/`, credits in CREDITS.md.
 *
 * Web Audio rather than <audio>: iPhones ignore an <audio> element's volume, so it can't fade.
 */

export type Mood = 'answer' | 'vote';
export type Track = 'lobby' | 'scores' | 'urgent' | `${GameId}-${Mood}`;
export type Sting = 'reveal' | 'winner' | 'drumroll' | 'timeup';

export interface Scene {
  track: Track | null;
  /** 0–1: how loud the track plays relative to the music volume (quieter under recordings). */
  level: number;
  /** The hurry-up starts this long before the deadline, ms (0: this phase has none). */
  hurryMs: number;
}

/** Phases by the music they get (the games share phase names where they're alike). */
const PHASE_MOOD: Record<string, Mood> = {
  intro: 'answer',
  answer: 'answer',
  lie: 'answer',
  caption: 'answer',
  clue: 'answer',
  write: 'answer',
  record: 'answer',
  draw: 'answer',
  vote: 'vote',
  pick: 'vote',
  guess: 'vote',
  // A result keeps the voting track going (under its sting) rather than swapping for 8 seconds.
  result: 'vote',
  reveal: 'vote',
  show: 'vote',
};
/** Players are doing something against the clock in these. */
const TIMED = new Set([
  'answer',
  'lie',
  'caption',
  'clue',
  'write',
  'record',
  'draw',
  'vote',
  'pick',
  'guess',
]);

export const HURRY_MS = 10_000;
/** Votes are short, so they hurry only at the very end. */
export const HURRY_VOTE_MS = 5_000;
/** The last stretch: ticks double and the hurry track lifts a semitone. */
const PANIC_S = 5;

/** What should be playing for this room. */
export function sceneFor(room: PublicRoom | null): Scene {
  const game = room?.game;
  if (!room || !game) return { track: 'lobby', level: 1, hurryMs: 0 };
  if (game.over) return { track: 'scores', level: 1, hurryMs: 0 };
  const phase = (game.view as { phase?: string }).phase ?? '';
  let mood = PHASE_MOOD[phase];
  if (game.id === 'doodle' && phase === 'guess') mood = 'answer'; // guessing is a writing step there
  let level = game.paused ? 0.3 : 1;
  let hurryMs = !TIMED.has(phase) || game.paused ? 0 : mood === 'vote' ? HURRY_VOTE_MS : HURRY_MS;
  // Reverse: phones record voices and the host plays them back, so the music keeps well under,
  // and off altogether when the host is itself a phone with a microphone open.
  if (game.id === 'reverse') {
    level *= room.phonesOnly ? 0 : phase === 'reveal' ? 0.12 : 0.3;
    if (room.phonesOnly) hurryMs = 0;
  }
  return { track: mood ? `${game.id}-${mood}` : 'scores', level, hurryMs };
}

/** What plays with `leftMs` to go: the scene's own track, or the hurry-up. */
export function trackAt(scene: Scene, leftMs: number): Track | null {
  return scene.hurryMs && leftMs > 0 && leftMs <= scene.hurryMs ? 'urgent' : scene.track;
}

/** Seconds before the deadline that get a tick: every second, then every half from 5. */
export function tickTimes(leftS: number): number[] {
  const times: number[] = [];
  for (let t = Math.floor(Math.min(leftS, HURRY_MS / 1000) * 2) / 2; t > 0; t -= 0.5)
    if (t <= PANIC_S || Number.isInteger(t)) times.push(t);
  return times;
}

const FADE_S = 0.8;
const CUT_S = 0.15;
/** Each sting's gain (evening out the recordings), and how long the music dips under it, s. */
const STINGS: Record<Sting, { gain: number; duckS: number }> = {
  reveal: { gain: 0.8, duckS: 3 },
  winner: { gain: 0.8, duckS: 9 },
  drumroll: { gain: 2.5, duckS: 3.5 },
  timeup: { gain: 1, duckS: 1.2 },
};
const VOLUME_KEY = 'gn:music-volume';
/** Loud enough to carry a room from a laptop's speakers. */
const DEFAULT_VOLUME = 0.85;

function storedVolume(): number {
  try {
    const stored = localStorage.getItem(VOLUME_KEY);
    const v = Number(stored);
    return stored !== null && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : DEFAULT_VOLUME;
  } catch {
    return DEFAULT_VOLUME;
  }
}

function setAudioSession(type: 'playback' | 'auto'): void {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session && session.type !== type) session.type = type;
}

interface Voice {
  track: Track;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

class MusicPlayer {
  volume = storedVolume();
  /** The browser refused to start audio before a click (shown as a hint on the TV). */
  blocked = false;
  /** What is actually sounding (for tests and the curious). */
  playing: Track | null = null;

  private ctx: AudioContext | null = null;
  /** Everything → master (volume, mute). Tracks go through `duck` first, stings don't. */
  private master!: GainNode;
  private duck!: GainNode;
  private readonly buffers = new Map<string, Promise<AudioBuffer | null>>();
  private voice: Voice | null = null;
  private wanted: Track | null = null;
  private level = 1;
  private ticks: { deadline: number; gain: GainNode } | null = null;
  private readonly listeners = new Set<() => void>();

  onChange(listener: () => void): void {
    this.listeners.add(listener);
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    try {
      localStorage.setItem(VOLUME_KEY, String(this.volume));
    } catch {
      // Not remembered.
    }
    this.applyVolume();
  }

  /** Plays what `scene` asks for; `deadline` (ms, this device's clock) drives the hurry-up. */
  update(scene: Scene, deadline: number | null): void {
    if (scene.track === null && !this.ctx) return;
    const ctx = this.context();
    if (!ctx) return;
    // iPhones mute page audio when the ring switch is off, unless the page says it's a player.
    // Never in Reverse: phones record there, and a player isn't allowed the microphone.
    setAudioSession(scene.track && !scene.track.startsWith('reverse') ? 'playback' : 'auto');
    this.applyVolume();
    const leftMs = deadline === null ? Infinity : deadline - Date.now();
    const track = trackAt(scene, leftMs);
    this.preload(scene.track);
    this.level = scene.level;
    const hurry = track === 'urgent' && deadline !== null;
    if (track !== this.wanted) {
      const cut = hurry || this.wanted === 'urgent';
      this.wanted = track;
      void this.swap(track, cut ? CUT_S : FADE_S, hurry ? deadline : null);
    } else if (this.voice) {
      this.voice.gain.gain.setTargetAtTime(this.level, ctx.currentTime, 0.2);
    }
    if (hurry) this.startTicks(deadline);
    else this.stopTicks();
  }

  sting(name: Sting, delayS = 0): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    void this.load(name).then((buffer) => {
      if (!buffer) return;
      const at = ctx.currentTime + delayS;
      const source = new AudioBufferSourceNode(ctx, { buffer });
      source.connect(new GainNode(ctx, { gain: STINGS[name].gain })).connect(this.master);
      source.start(at);
      const duck = this.duck.gain;
      duck.setTargetAtTime(name === 'timeup' ? 0.02 : 0.3, at, 0.03);
      duck.setTargetAtTime(1, at + STINGS[name].duckS, 0.3);
    });
  }

  /** Called on any tap: browsers allow audio only once the page has been interacted with. */
  resume(create = false): void {
    const ctx = this.ctx ?? (create ? this.context() : null);
    if (!ctx || ctx.state === 'running') return;
    void ctx
      .resume()
      .then(() => this.setBlocked(false))
      .catch(() => undefined);
  }

  stopAll(): void {
    this.update({ track: null, level: 0, hurryMs: 0 }, null);
  }

  private setBlocked(blocked: boolean): void {
    if (blocked === this.blocked) return;
    this.blocked = blocked;
    for (const listener of this.listeners) listener();
  }

  private context(): AudioContext | null {
    if (this.ctx) return this.ctx;
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;
      this.master = new GainNode(ctx, { gain: 0 });
      this.duck = new GainNode(ctx, { gain: 1 });
      this.duck.connect(this.master).connect(ctx.destination);
      ctx.onstatechange = () => ctx.state === 'running' && this.setBlocked(false);
      void ctx.resume().catch(() => undefined);
      setTimeout(() => this.setBlocked(ctx.state !== 'running'), 400);
      return ctx;
    } catch {
      return null; // no Web Audio: a quiet night
    }
  }

  private applyVolume(): void {
    // A curve, so the slider feels even; full volume is 1.
    if (this.ctx)
      this.master.gain.setTargetAtTime(isMuted() ? 0 : this.volume ** 1.5, this.ctx.currentTime, 0.05);
  }

  private load(name: Track | Sting): Promise<AudioBuffer | null> {
    let buffer = this.buffers.get(name);
    if (!buffer) {
      buffer = fetch(`/music/${name}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((data) => this.ctx!.decodeAudioData(data))
        .catch(() => {
          this.buffers.delete(name); // try again next time it's wanted
          return null;
        });
      this.buffers.set(name, buffer);
    }
    return buffer;
  }

  /** Loads what this game will need next, and drops the other games' tracks (they're big decoded). */
  private preload(track: Track | null): void {
    const game = track?.match(/^(\w+)-/)?.[1];
    if (!game || this.buffers.has(`${game}-answer`)) return;
    for (const name of this.buffers.keys())
      if (/-(answer|vote)$/.test(name) && !name.startsWith(`${game}-`)) this.buffers.delete(name);
    for (const name of [`${game}-answer`, `${game}-vote`, 'urgent', 'timeup', 'reveal'])
      void this.load(name as Track);
  }

  private async swap(track: Track | null, fadeS: number, deadline: number | null): Promise<void> {
    const ctx = this.ctx!;
    const buffer = track ? await this.load(track) : null;
    if (track !== this.wanted) return; // overtaken while loading
    const now = ctx.currentTime;
    if (this.voice) {
      const { gain, source } = this.voice;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + fadeS);
      source.stop(now + fadeS + 0.05);
      this.voice = null;
    }
    this.playing = buffer ? track : null;
    if (!track || !buffer) {
      if (track) this.wanted = null; // failed to load: ask again on the next update
      return;
    }
    const source = new AudioBufferSourceNode(ctx, { buffer, loop: true });
    const gain = new GainNode(ctx, { gain: 0 });
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(this.level, now + (deadline ? 0.02 : fadeS));
    if (deadline !== null) {
      // The final seconds: one semitone up and faster.
      const panicAt = now + (deadline - Date.now()) / 1000 - PANIC_S;
      if (panicAt > now + 0.5) source.playbackRate.setValueAtTime(1.06, panicAt);
    }
    source.connect(gain).connect(this.duck);
    source.start(now);
    this.voice = { track, source, gain };
  }

  /** A tick on each second the timer shows, scheduled on the audio clock so they never wobble. */
  private startTicks(deadline: number): void {
    if (this.ticks && Math.abs(this.ticks.deadline - deadline) < 50) return;
    this.stopTicks();
    const ctx = this.ctx!;
    if (ctx.state !== 'running') return;
    const gain = new GainNode(ctx, { gain: 0.5 });
    gain.connect(this.master);
    this.ticks = { deadline, gain };
    const leftS = (deadline - Date.now()) / 1000;
    for (const t of tickTimes(leftS)) {
      const at = ctx.currentTime + leftS - t;
      const osc = new OscillatorNode(ctx, { type: 'square', frequency: Number.isInteger(t) ? 1500 : 1050 });
      const amp = new GainNode(ctx, { gain: 0 });
      amp.gain.setValueAtTime(t <= PANIC_S ? 0.3 : 0.2, at);
      amp.gain.exponentialRampToValueAtTime(0.001, at + 0.045);
      osc.connect(amp).connect(gain);
      osc.start(at);
      osc.stop(at + 0.06);
    }
  }

  private stopTicks(): void {
    this.ticks?.gain.disconnect();
    this.ticks = null;
  }
}

export const music = new MusicPlayer();

if (typeof window !== 'undefined') (window as unknown as { __music: unknown }).__music = music;
