import { deal, maturityOk } from '../../content/deal';
import type { HotTake } from '../../content/schema';
import {
  asRecord,
  secs,
  type Ctx,
  type GameModule,
  type Player,
  type PlayerId,
  type Timed,
} from '../../platform/module';
import { addPoints } from '../../platform/scores';
import { pick } from '../bots';

/**
 * Hot Takes: how well do you know your friends? "Who's most likely to…" questions: pick a
 * player, and score if you picked who the group picked.
 */

const REVEAL_MS = secs(10);
export const MAJORITY_POINTS = 500;

export interface HotSettings {
  questions: number;
  answerSecs: number;
  maturity: string;
  [key: string]: string | number;
}

export type HotPhase = 'answer' | 'reveal' | 'done';

export interface HotState extends Timed {
  phase: HotPhase;
  index: number;
  players: Player[];
  settings: HotSettings;
  questions: HotTake[];
  /** Voter → player picked. */
  picks: Record<PlayerId, PlayerId>;
  scores: Record<PlayerId, number>;
  gained: Record<PlayerId, number>;
  used: string[];
}

const question = (s: HotState) => s.questions[s.index]!;
const ids = (s: HotState) => s.players.map((p) => p.id);
const answered = (s: HotState, id: PlayerId) => s.picks[id] !== undefined;

/** The most-picked players. */
export function topPicks(s: HotState): PlayerId[] {
  const counts: Record<PlayerId, number> = {};
  for (const target of Object.values(s.picks)) counts[target] = (counts[target] ?? 0) + 1;
  const max = Math.max(0, ...Object.values(counts));
  return max ? Object.keys(counts).filter((id) => counts[id] === max) : [];
}

function reveal(s: HotState, ctx: Ctx): HotState {
  const scores = { ...s.scores };
  const gained: Record<PlayerId, number> = {};
  const top = topPicks(s);
  for (const [voter, target] of Object.entries(s.picks)) {
    if (!top.includes(target)) continue;
    addPoints(scores, voter, MAJORITY_POINTS);
    addPoints(gained, voter, MAJORITY_POINTS);
  }
  return { ...s, scores, gained, phase: 'reveal', deadline: ctx.now + REVEAL_MS };
}

function startQuestion(s: HotState, ctx: Ctx): HotState {
  if (s.index >= s.questions.length)
    return { ...s, index: s.questions.length - 1, phase: 'done', deadline: null };
  return {
    ...s,
    phase: 'answer',
    deadline: ctx.now + secs(s.settings.answerSecs),
    picks: {},
    gained: {},
  };
}

function next(s: HotState, ctx: Ctx): HotState {
  switch (s.phase) {
    case 'answer':
      return reveal(s, ctx);
    case 'reveal':
      return startQuestion({ ...s, index: s.index + 1 }, ctx);
    case 'done':
      return s;
  }
}

export const hotTakes: GameModule<HotState, HotSettings> = {
  id: 'hottakes',
  minPlayers: 3,
  maxPlayers: 10,
  settings: [
    {
      key: 'questions',
      label: 'Questions',
      options: [6, 8, 10, 12].map((n) => ({ value: n, label: String(n) })),
    },
    {
      key: 'answerSecs',
      label: 'Answer time',
      options: [20, 30, 45].map((n) => ({ value: n, label: `${n}s` })),
    },
    {
      key: 'maturity',
      label: 'Content',
      options: [
        { value: 'family', label: 'Family friendly' },
        { value: 'adult', label: 'Anything goes (18+)' },
      ],
    },
  ],
  defaults: { questions: 8, answerSecs: 30, maturity: 'family' },

  init(players, settings, ctx) {
    const count = Math.max(1, Math.min(15, Number(settings.questions) || 8));
    const filter = (q: HotTake) => maturityOk(settings.maturity, q);
    let questions = deal(ctx.content.hottakes, count, ctx.rng, ctx.content.recent, filter);
    if (!questions.length) {
      questions = [
        {
          id: 'fallback',
          text: 'Who is most likely to win this game?',
          category: 'who',
          maturity: 'family',
          source: 'original',
        },
      ];
    }
    const s: HotState = {
      phase: 'answer',
      deadline: null,
      index: 0,
      players,
      settings: { ...settings, answerSecs: Number(settings.answerSecs) },
      questions,
      picks: {},
      scores: Object.fromEntries(players.map((p) => [p.id, 0])),
      gained: {},
      used: questions.map((q) => q.id),
    };
    return startQuestion(s, ctx);
  },

  act(s, from, raw, ctx) {
    const action = asRecord(raw);
    if (s.phase !== 'answer' || !ids(s).includes(from) || answered(s, from)) return s;
    const target = action.player;
    if (action.type !== 'pick' || typeof target !== 'string' || !ids(s).includes(target)) return s;
    const next1 = { ...s, picks: { ...s.picks, [from]: target } };
    return ids(next1).every((id) => answered(next1, id)) ? next(next1, ctx) : next1;
  },

  advance: (s, ctx) => next(s, ctx),

  view(s) {
    const q = question(s);
    const revealed = s.phase === 'reveal';
    return {
      phase: s.phase,
      deadline: s.deadline,
      index: s.index,
      count: s.questions.length,
      question: q.text,
      picks: revealed ? s.picks : null,
      top: revealed ? topPicks(s) : null,
      waiting: s.phase === 'answer' ? ids(s).filter((id) => !answered(s, id)) : [],
      scores: s.scores,
      gained: s.gained,
    };
  },

  privateView(s, id) {
    return { picked: s.picks[id] ?? null };
  },

  botAction(s, bot, rng) {
    if (s.phase !== 'answer' || answered(s, bot)) return null;
    return { type: 'pick', player: pick(ids(s), rng) };
  },

  scores: (s) => s.scores,
  done: (s) => s.phase === 'done',
  used: (s) => s.used,
};
