import type { GameId, PlayerId } from '../../platform/module';
import type { PublicPlayer, PublicRoom } from '../../net/gnProtocol';
import { charOf } from '../../platform/look';
import { h } from '../dom';
import { dubsSvg, guestSvg, type Mood } from './cast';
import { play } from './sound';

/** Colours a player can have (their skin and their name), at least one per seat. */
export const PLAYER_COLORS = [
  '#ff5c7a',
  '#ffa04d',
  '#ffd43b',
  '#4fd07f',
  '#2fd0b0',
  '#4db4ff',
  '#8093ff',
  '#b590ff',
  '#ff8ac4',
  '#b4e34b',
  '#f6cfa6',
  '#cf955f',
  '#a9b8cc',
  '#f2ead8',
];

/** Behind a player's portrait. The first is a light tint of their colour. */
export const BACKGROUNDS = [
  null,
  '#ffffff',
  '#ffd84a',
  '#ff9acb',
  '#7fc8ff',
  '#a6e34b',
  '#c3a3ff',
  '#ffb24d',
  '#4a3a78',
];

export interface GameInfo {
  id: GameId;
  title: string;
  tagline: string;
  blurb: string;
  players: string;
  minutes: string;
  /** False for games played just for laughs (no winner screen). */
  scored?: boolean;
}

export const GAMES: Record<GameId, GameInfo> = {
  reverse: {
    id: 'reverse',
    title: 'Reverse',
    tagline: 'Say it backwards.',
    blurb: 'Record secret words, then decode each other’s backwards recordings by copying the sound.',
    players: '2–10 players',
    minutes: '10–15 min',
  },
  quip: {
    id: 'quip',
    title: 'Quip Battle',
    tagline: 'Write. Vote. Laugh.',
    blurb: 'Two players answer each ridiculous prompt. Everyone else picks the funnier one.',
    players: '3–10 players',
    minutes: '15–20 min',
  },
  bluff: {
    id: 'bluff',
    title: 'Bluff It',
    tagline: 'Make up lies. Fool your friends.',
    blurb: 'Invent believable fake answers to strange trivia, then find the real one among them.',
    players: '2–10 players',
    minutes: '10–20 min',
  },
  sketch: {
    id: 'sketch',
    title: 'Sketch It',
    tagline: 'Bad drawings. Great laughs.',
    blurb: 'Draw an absurd prompt, then trick everyone with fake titles for each other’s doodles.',
    players: '3–10 players',
    minutes: '15–20 min',
  },
  oddone: {
    id: 'oddone',
    title: 'Odd One Out',
    tagline: 'One of you is faking it.',
    blurb: 'Everyone gets the same secret word but one. Give a clue, then vote out the faker.',
    players: '3–10 players',
    minutes: '10–15 min',
  },
  hottakes: {
    id: 'hottakes',
    title: 'Hot Takes',
    tagline: 'How well do you know them?',
    blurb: 'Who’s most likely to…? Pick a friend, and score by picking who the group picks.',
    players: '3–10 players',
    minutes: '10 min',
  },
  doodle: {
    id: 'doodle',
    title: 'Telephone Doodle',
    tagline: 'Write. Draw. Guess. Repeat.',
    blurb: 'A phrase becomes a drawing becomes a guess becomes a drawing… then watch it fall apart.',
    scored: false,
    players: '3–10 players',
    minutes: '15–20 min',
  },
};

export const colorOf = (p: { color: number } | undefined): string =>
  PLAYER_COLORS[(p?.color ?? 0) % PLAYER_COLORS.length]!;

export function playerMap(room: PublicRoom): Map<PlayerId, PublicPlayer> {
  return new Map(room.players.map((p) => [p.id, p]));
}

/** An element holding one of our own SVG strings (never other people's text). */
export function drawn(className: string, svg: string): HTMLElement {
  const el = h('span', { class: className });
  el.innerHTML = svg;
  return el;
}

/** The player's character: a round portrait, or (`lg`) the whole figure. */
export function avatar(p: PublicPlayer | undefined, size: 'sm' | 'md' | 'lg' = 'md'): HTMLElement {
  const el = drawn(
    `gn-avatar ${size}${p && !p.online ? ' away' : ''}`,
    guestSvg(p ? charOf(p) : 0, colorOf(p)),
  );
  el.style.setProperty('--pc', colorOf(p));
  const bg = BACKGROUNDS[p?.bg ?? 0];
  if (bg) el.style.setProperty('--bg-pick', bg);
  if (p) el.title = p.name;
  return el;
}

/** Dubs, with an optional line to say. He gets nervous when the clock runs low. */
export function dubs(mood: Mood, line?: string | null): HTMLElement {
  const el = drawn('gn-dubs', dubsSvg(mood));
  el.dataset.mood = mood;
  if (line) el.append(h('span', { class: 'gn-bubble' }, line));
  return el;
}

export function nameTag(p: PublicPlayer | undefined): HTMLElement {
  return h('span', { class: 'gn-name', style: `--pc:${colorOf(p)}` }, p?.name ?? 'Someone');
}

/** A countdown to `deadline` (host clock). The ticker below keeps every one up to date. */
export function timer(deadline: number | null, paused = false, big = false): HTMLElement | null {
  if (deadline === null) return null;
  return h(
    'div',
    {
      class: `gn-timer${big ? ' big' : ''}${paused ? ' paused' : ''}`,
      'data-deadline': String(deadline),
      'data-testid': 'timer',
    },
    h('span', { class: 'gn-timer-num' }, ''),
  );
}

/** From here the clock makes Dubs nervous. */
const NERVOUS_S = 10;
/** The longest time left seen for each deadline, so the ring drains from full. */
const fullTime = new Map<string, number>();

let clock: () => number = Date.now;
let tickSounds = false;
let lastTickSecond = -1;

/** Starts updating countdowns from `hostNow` (TV: its own clock; phones: the TV's). */
export function startTicker(hostNow: () => number, sounds: boolean): void {
  clock = hostNow;
  tickSounds = sounds;
}

function updateTimers(): void {
  const now = clock();
  let lowest = Infinity;
  document.querySelectorAll<HTMLElement>('[data-deadline]').forEach((el) => {
    if (el.classList.contains('paused')) return;
    const deadline = Number(el.dataset.deadline);
    const left = Math.max(0, Math.ceil((deadline - now) / 1000));
    lowest = Math.min(lowest, left);
    const num = el.querySelector('.gn-timer-num');
    if (num && num.textContent !== String(left)) num.textContent = String(left);
    el.classList.toggle('low', left <= 5);
    const full = Math.max(fullTime.get(el.dataset.deadline!) ?? 1, (deadline - now) / 1000);
    fullTime.set(el.dataset.deadline!, full);
    el.style.setProperty('--left', String(Math.max(0, (deadline - now) / 1000 / full)));
  });
  document.querySelectorAll<HTMLElement>('.gn-stage .gn-dubs').forEach((el) => {
    const svg = el.querySelector('svg');
    const mood = lowest <= NERVOUS_S ? 'shocked' : el.dataset.mood!;
    if (svg && svg.dataset.mood !== mood) svg.dataset.mood = mood;
  });
  if (tickSounds && lowest <= 5 && lowest > 0 && lowest !== lastTickSecond) play('tick');
  lastTickSecond = lowest;
}

/**
 * Sends what's on screen when time runs out (the player didn't press submit): registered by a
 * screen with its phase's deadline, fired once a little before it so it reaches the host in time.
 * Every re-render of the screen registers again; `clearAutoSubmits` drops the stale ones.
 */
export const AUTO_SUBMIT_LEAD_MS = 1500;
const autoSubmits = new Map<string, { deadline: number; fire: () => void }>();
const autoFired = new Set<string>();

export function autoSubmit(key: string, deadline: number | null, paused: boolean, fire: () => void): void {
  if (deadline === null || paused) return;
  // Keyed by the deadline too: a new game or step never collides with an old one.
  const id = `${key}@${deadline}`;
  if (!autoFired.has(id)) autoSubmits.set(id, { deadline, fire });
}

export function clearAutoSubmits(): void {
  autoSubmits.clear();
}

function runAutoSubmits(): void {
  const now = clock();
  for (const [key, a] of autoSubmits) {
    if (now < a.deadline - AUTO_SUBMIT_LEAD_MS) continue;
    autoSubmits.delete(key);
    autoFired.add(key);
    a.fire();
  }
}

setInterval(() => {
  updateTimers();
  runAutoSubmits();
}, 200);
export const refreshTimers = updateTimers;

/** Text typed on this device, by field, so a re-render never loses it. */
export const drafts = new Map<string, string>();

const forgets: (() => void)[] = [() => drafts.clear()];
/** Registers what a new game must start without (half-typed answers, drawings, picks). */
export const onNewGame = (forget: () => void): void => void forgets.push(forget);
export const newGame = (): void => forgets.forEach((forget) => forget());

export function draftInput(
  key: string,
  props: Record<string, unknown> & { multiline?: boolean },
): HTMLInputElement | HTMLTextAreaElement {
  const { multiline, ...rest } = props;
  const el = multiline
    ? h('textarea', { rows: 3, ...rest, 'data-draft': key })
    : h('input', { type: 'text', autocomplete: 'off', ...rest, 'data-draft': key });
  el.value = drafts.get(key) ?? '';
  el.addEventListener('input', () => drafts.set(key, el.value));
  el.addEventListener('focus', () =>
    setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 250),
  );
  return el;
}

/** Replaces `root`'s content, keeping the focused draft field focused (and its caret). */
export function swap(root: HTMLElement, next: Node): void {
  const active = document.activeElement as HTMLInputElement | null;
  const key = active?.dataset?.draft;
  const start = active?.selectionStart ?? null;
  root.replaceChildren(next);
  if (key) {
    const again = root.querySelector<HTMLInputElement>(`[data-draft="${CSS.escape(key)}"]`);
    if (again) {
      again.focus({ preventScroll: true });
      if (start !== null) again.setSelectionRange(start, start);
    }
  }
  updateTimers();
}

/** Points a player gained this round, as a bubble. */
export function gainedBadge(points: number | undefined): HTMLElement | null {
  if (!points) return null;
  return h('span', { class: 'gn-gain' }, `+${points.toLocaleString()}`);
}

export function scoreList(
  room: PublicRoom,
  scores: Record<PlayerId, number>,
  gained: Record<PlayerId, number> = {},
): HTMLElement {
  const players = playerMap(room);
  const ids = room.game?.players ?? Object.keys(scores);
  const rows = ids
    .map((id) => ({ id, p: players.get(id), score: scores[id] ?? 0 }))
    .filter((r) => r.p)
    .sort((a, b) => b.score - a.score);
  return h(
    'ol',
    { class: 'gn-scores', 'data-testid': 'scores' },
    rows.map((r, i) =>
      h(
        'li',
        { style: `--pc:${colorOf(r.p)}; --i:${i}` },
        avatar(r.p, 'sm'),
        h('span', { class: 'gn-scores-name' }, r.p!.name),
        gainedBadge(gained[r.id]),
        h('b', { class: 'gn-scores-pts' }, (r.score ?? 0).toLocaleString()),
      ),
    ),
  );
}

/** Who voted for something: each one's face with their name under it. */
export function voters(
  ids: PlayerId[] | null,
  players: Map<PlayerId, PublicPlayer>,
  label: string,
): HTMLElement {
  return h(
    'div',
    { class: 'gn-votes', 'data-testid': 'voters' },
    h('span', { class: 'gn-votes-label' }, ids?.length ? label : 'No votes'),
    (ids ?? []).map((id) =>
      h(
        'span',
        { class: 'gn-voter' },
        avatar(players.get(id), 'sm'),
        h('small', {}, players.get(id)?.name ?? '?'),
      ),
    ),
  );
}

/** Small avatars of who we're still waiting for. */
export function waitingRow(room: PublicRoom, waiting: PlayerId[], label = 'Waiting for'): HTMLElement | null {
  if (!waiting.length) return null;
  const players = playerMap(room);
  return h(
    'div',
    { class: 'gn-waiting', 'data-testid': 'waiting' },
    h('span', {}, label),
    waiting.map((id) => avatar(players.get(id), 'sm')),
  );
}

/** Who had finished the last time a crew was drawn, so only new arrivals jump. */
let crewDone = { deadline: null as number | null, ids: new Set<PlayerId>() };

/** Everyone in the game, standing on the TV: a shadow until they're done, then they pop in. */
export function crew(
  room: PublicRoom,
  waiting: PlayerId[],
  deadline: number | null,
  label: string,
): HTMLElement {
  const players = playerMap(room);
  if (crewDone.deadline !== deadline) crewDone = { deadline, ids: new Set() };
  return h(
    'div',
    { class: 'gn-crew', 'data-testid': 'waiting' },
    (room.game?.players ?? []).map((id) => {
      const p = players.get(id);
      const busy = waiting.includes(id);
      const fresh = !busy && !crewDone.ids.has(id);
      if (!busy) crewDone.ids.add(id);
      return h(
        'div',
        {
          class: `gn-crew-member${busy ? ' busy' : ''}${fresh ? ' fresh' : ''}`,
          title: busy ? `${label} ${p?.name ?? ''}` : (p?.name ?? ''),
        },
        avatar(p, 'lg'),
        h('span', {}, p?.name ?? '?'),
      );
    }),
  );
}
