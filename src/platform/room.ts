import { charOf, cleanLook, freeLook } from './look';
import { asRecord } from './module';
import type { Ctx, GameId, GameModule, Player, PlayerId, Timed } from './module';
import { standings, winners, type Standing } from './scores';

/** Players a room takes (one colour each). */
export const MAX_PLAYERS = 10;
export const NAME_MAX = 14;
/** How long the how-to-play screen stays up, unless everyone's ready sooner. */
export const TUTORIAL_MS = 26_000;

export interface GameSession {
  id: GameId;
  /** Who plays this game (the room's players when it started). */
  players: PlayerId[];
  state: Timed;
  /** Set when the rules say the game is over: the results screen shows. */
  over: boolean;
}

export interface GameResult {
  game: GameId;
  standings: Standing[];
  winners: PlayerId[];
}

/**
 * A Game Night room: lives on the TV (the host), outlasts any one game. Players keep their
 * identity across games; the host picks, configures, starts, pauses, skips and ends games.
 */
export interface RoomState {
  code: string;
  players: Player[];
  kicked: PlayerId[];
  selected: GameId;
  settings: Partial<Record<GameId, Record<string, string | number>>>;
  game: GameSession | null;
  /** The last finished game, for the results screen. */
  result: GameResult | null;
  /** Game Night standings: games won per player (ties count for everyone tied). */
  wins: Record<PlayerId, number>;
  /** Paused since (host ms), or null. */
  paused: number | null;
  /** No TV: one phone hosts and plays, and every phone shows what the TV would. */
  phonesOnly?: boolean;
  /** The player who can run the room from their phone (rooms with a TV), or null. */
  controller: PlayerId | null;
  /** How to play, shown before a game this room hasn't played yet. */
  tutorial: { game: GameId; deadline: number; ready: PlayerId[] } | null;
  /** Games already explained. */
  seen: GameId[];
  /** Prompts already shown in this room, oldest first. */
  used: string[];
  /** Games started so far; tells one game from the next. */
  gamesStarted: number;
}

export type RoomAction =
  | { type: 'join'; id: PlayerId; name: string; look?: unknown }
  | { type: 'rename'; id: PlayerId; name: string }
  | { type: 'look'; id: PlayerId; look: unknown }
  | { type: 'ready'; id: PlayerId }
  | { type: 'controller'; id: PlayerId | null }
  | { type: 'kick'; id: PlayerId }
  | { type: 'addBot'; id: PlayerId; name: string }
  | { type: 'select'; game: GameId }
  | { type: 'setting'; game: GameId; key: string; value: string | number }
  | { type: 'start' }
  | { type: 'restart' }
  | { type: 'lobby' }
  | { type: 'pause' }
  | { type: 'resume' }
  /** `deadline`: only if this phase is still on (a tap from a phone can arrive late). */
  | { type: 'skip'; deadline?: number | null }
  | { type: 'play'; from: PlayerId; action: unknown }
  | { type: 'tick' };

/**
 * What the controlling player's phone asked for, checked, or null when it isn't theirs to do.
 * Adding a bot is the host's job (it names them), so it isn't here.
 */
export function controlAction(raw: unknown): RoomAction | null {
  const a = asRecord(raw);
  switch (a.type) {
    case 'start':
    case 'restart':
    case 'lobby':
    case 'pause':
    case 'resume':
      return { type: a.type };
    case 'skip':
      return { type: 'skip', deadline: typeof a.deadline === 'number' ? a.deadline : null };
    case 'select':
      return typeof a.game === 'string' ? { type: 'select', game: a.game as GameId } : null;
    case 'setting':
      return typeof a.game === 'string' &&
        typeof a.key === 'string' &&
        (typeof a.value === 'string' || typeof a.value === 'number')
        ? { type: 'setting', game: a.game as GameId, key: a.key, value: a.value }
        : null;
    case 'kick':
      return typeof a.id === 'string' ? { type: 'kick', id: a.id } : null;
    default:
      return null;
  }
}

export type Modules = Readonly<Record<GameId, GameModule>>;

export function newRoom(code: string, phonesOnly = false): RoomState {
  return {
    ...(phonesOnly ? { phonesOnly: true } : {}),
    code,
    players: [],
    kicked: [],
    selected: 'quip',
    settings: {},
    game: null,
    result: null,
    wins: {},
    paused: null,
    controller: null,
    tutorial: null,
    seen: [],
    used: [],
    gamesStarted: 0,
  };
}

export function cleanName(name: unknown, taken: string[]): string {
  const base =
    (typeof name === 'string' ? name : '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) || 'Player';
  const lower = taken.map((n) => n.toLowerCase());
  if (!lower.includes(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base.slice(0, NAME_MAX - 2)} ${n}`;
    if (!lower.includes(candidate.toLowerCase())) return candidate;
  }
}

export function settingsFor(room: RoomState, module: GameModule): Record<string, string | number> {
  return { ...(module.defaults as Record<string, string | number>), ...room.settings[module.id] };
}

/** The game's state, with the room's `Ctx`, through one of its rule functions. */
function withGame(room: RoomState, modules: Modules, update: (m: GameModule, s: Timed) => Timed): RoomState {
  const game = room.game;
  if (!game || game.over) return room;
  const module = modules[game.id];
  const state = update(module, game.state);
  if (state === game.state) return room;
  const over = module.done(state);
  const next: RoomState = {
    ...room,
    game: { ...game, state, over },
    used: addUsed(room.used, module.used(game.state), module.used(state)),
  };
  return over ? finish(next, modules) : next;
}

/** The room's seen prompts, plus the ones a game just showed. */
function addUsed(used: string[], before: string[], after: string[]): string[] {
  const shown = after.filter((id) => !before.includes(id));
  return shown.length ? [...used.filter((id) => !shown.includes(id)), ...shown] : used;
}

function finish(room: RoomState, modules: Modules): RoomState {
  const game = room.game!;
  const module = modules[game.id];
  const players = room.players.filter((p) => game.players.includes(p.id));
  const rows = standings(players, module.scores(game.state));
  const won = winners(rows);
  const wins = { ...room.wins };
  for (const id of won) wins[id] = (wins[id] ?? 0) + 1;
  return { ...room, wins, result: { game: game.id, standings: rows, winners: won } };
}

function start(room: RoomState, id: GameId, modules: Modules, ctx: Ctx): RoomState {
  const module = modules[id];
  if (room.players.length < module.minPlayers) return room;
  const players = room.players.slice(0, module.maxPlayers);
  const state = module.init(players, settingsFor(room, module), { ...ctx, used: new Set(room.used) });
  return {
    ...room,
    tutorial: null,
    seen: room.seen.includes(id) ? room.seen : [...room.seen, id],
    used: addUsed(room.used, [], module.used(state)),
    gamesStarted: room.gamesStarted + 1,
    selected: id,
    paused: null,
    result: null,
    game: { id, players: players.map((p) => p.id), state, over: false },
  };
}

/** Ends the how-to-play screen: the game starts (or not, if too many players have left). */
function endTutorial(room: RoomState, modules: Modules, ctx: Ctx): RoomState {
  const ready = { ...room, tutorial: null };
  return room.tutorial ? start(ready, room.tutorial.game, modules, ctx) : room;
}

/**
 * The room's rules. Returns the same object when an action doesn't apply. Who may send what
 * is checked by the network layer (`HostRoom`); ids in `join` come from it too.
 */
export function reduceRoom(room: RoomState, action: RoomAction, modules: Modules, ctx: Ctx): RoomState {
  switch (action.type) {
    case 'join': {
      if (room.kicked.includes(action.id)) return room;
      if (room.players.some((p) => p.id === action.id)) return room;
      if (room.players.length >= MAX_PLAYERS) return room;
      const player: Player = {
        id: action.id,
        name: cleanName(
          action.name,
          room.players.map((p) => p.name),
        ),
        ...freeLook(room.players, cleanLook(action.look)),
      };
      return { ...room, players: [...room.players, player] };
    }

    case 'addBot': {
      if (room.players.length >= MAX_PLAYERS || room.players.some((p) => p.id === action.id)) return room;
      const player: Player = {
        id: action.id,
        name: cleanName(
          action.name,
          room.players.map((p) => p.name),
        ),
        ...freeLook(room.players),
        bot: true,
      };
      return { ...room, players: [...room.players, player] };
    }

    case 'rename': {
      const index = room.players.findIndex((p) => p.id === action.id);
      if (index < 0) return room;
      const others = room.players.filter((p) => p.id !== action.id).map((p) => p.name);
      const name = cleanName(action.name, others);
      if (name === room.players[index]!.name) return room;
      const players = room.players.map((p) => (p.id === action.id ? { ...p, name } : p));
      return { ...room, players };
    }

    case 'look': {
      const player = room.players.find((p) => p.id === action.id);
      if (!player) return room;
      const others = room.players.filter((p) => p !== player);
      const wish = cleanLook(action.look);
      // Someone else has it: they keep theirs, and this player stays as they were.
      if (others.some((p) => charOf(p) === wish.char)) delete wish.char;
      if (others.some((p) => p.color === wish.color)) delete wish.color;
      const look = freeLook(others, { char: charOf(player), color: player.color, bg: player.bg, ...wish });
      if (look.char === player.char && look.color === player.color && look.bg === player.bg) return room;
      return { ...room, players: room.players.map((p) => (p === player ? { ...p, ...look } : p)) };
    }

    case 'ready': {
      const t = room.tutorial;
      if (!t || t.ready.includes(action.id) || !room.players.some((p) => p.id === action.id)) return room;
      const next = { ...room, tutorial: { ...t, ready: [...t.ready, action.id] } };
      return room.players.every((p) => p.bot || next.tutorial.ready.includes(p.id))
        ? endTutorial(next, modules, ctx)
        : next;
    }

    case 'controller': {
      if (room.phonesOnly || action.id === room.controller) return room;
      if (action.id !== null && !room.players.some((p) => p.id === action.id && !p.bot)) return room;
      return { ...room, controller: action.id };
    }

    case 'kick': {
      if (!room.players.some((p) => p.id === action.id)) return room;
      return {
        ...room,
        controller: room.controller === action.id ? null : room.controller,
        players: room.players.filter((p) => p.id !== action.id),
        kicked: [...room.kicked, action.id],
      };
    }

    case 'select':
      if (!Object.hasOwn(modules, action.game) || room.game || room.tutorial) return room;
      return action.game === room.selected ? room : { ...room, selected: action.game };

    case 'setting': {
      const module = Object.hasOwn(modules, action.game) ? modules[action.game] : undefined;
      const def = module?.settings.find((s) => s.key === action.key);
      if (!def) return room;
      const valid =
        def.options.some((o) => o.value === action.value) ||
        (action.key === 'category' && typeof action.value === 'string' && action.value.length <= 40);
      if (!valid) return room;
      const settings = {
        ...room.settings,
        [action.game]: { ...room.settings[action.game], [action.key]: action.value },
      };
      return { ...room, settings };
    }

    case 'start':
      if ((room.game && !room.game.over) || room.tutorial) return room;
      if (room.seen.includes(room.selected)) return start(room, room.selected, modules, ctx);
      if (room.players.length < modules[room.selected].minPlayers) return room;
      return {
        ...room,
        game: null,
        result: null,
        paused: null,
        tutorial: { game: room.selected, deadline: ctx.now + TUTORIAL_MS, ready: [] },
      };

    case 'restart':
      if (!room.game?.over) return room;
      return start(room, room.game.id, modules, ctx);

    case 'lobby':
      if (!room.game && !room.tutorial) return room;
      return { ...room, game: null, tutorial: null, paused: null };

    case 'pause':
      if (!room.game || room.game.over || room.paused !== null) return room;
      return { ...room, paused: ctx.now };

    case 'resume': {
      if (room.paused === null || !room.game) return { ...room, paused: null };
      const delay = ctx.now - room.paused;
      const state = room.game.state;
      const shifted = state.deadline === null ? state : { ...state, deadline: state.deadline + delay };
      return { ...room, paused: null, game: { ...room.game, state: shifted } };
    }

    case 'skip':
      if (action.deadline !== undefined && action.deadline !== (room.tutorial ?? room.game?.state)?.deadline)
        return room;
      if (room.tutorial) return endTutorial(room, modules, ctx);
      return withGame(room, modules, (m, s) => m.advance(s, ctx));

    case 'play': {
      const game = room.game;
      if (!game || !game.players.includes(action.from) || room.kicked.includes(action.from)) return room;
      return withGame(room, modules, (m, s) => m.act(s, action.from, action.action, ctx));
    }

    case 'tick': {
      if (room.tutorial) return ctx.now < room.tutorial.deadline ? room : endTutorial(room, modules, ctx);
      const deadline = room.game?.state.deadline;
      if (room.paused !== null || deadline === null || deadline === undefined || ctx.now < deadline)
        return room;
      return withGame(room, modules, (m, s) => m.advance(s, ctx));
    }
  }
}
