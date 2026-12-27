import { describe, expect, it } from 'vitest';
import { deal } from '../content/deal';
import { modules } from '../games/registry';
import { players, testCtx } from '../test/fixtures';
import { newRoom, reduceRoom, type RoomAction, type RoomState } from './room';
import { seeded, shuffle } from './rng';
import { standings, winners } from './scores';
import { normalizeAnswer, sameAnswer } from './text';

const ctx = testCtx();
const run = (room: RoomState, ...actions: RoomAction[]) =>
  actions.reduce((r, a) => reduceRoom(r, a, modules, ctx), room);

function roomWith(n: number): RoomState {
  return run(newRoom('ABCD'), ...players(n).map((p) => ({ type: 'join' as const, id: p.id, name: p.name })));
}

describe('text', () => {
  it('normalizes answers', () => {
    expect(normalizeAnswer('  The  Eiffel-Tower! ')).toBe('eiffel tower');
    expect(normalizeAnswer('Café')).toBe('cafe');
    expect(sameAnswer('A unicorn', 'unicorn')).toBe(true);
    expect(sameAnswer('hot dog', 'hotdog')).toBe(true);
    expect(sameAnswer('elephant', 'elephent')).toBe(true);
    expect(sameAnswer('cat', 'car')).toBe(false);
    expect(sameAnswer('1985', '1986')).toBe(false);
    expect(sameAnswer('', '')).toBe(false);
  });
});

describe('scores', () => {
  it('ranks with ties', () => {
    const rows = standings(players(4), { p0: 5, p1: 9, p2: 5, p3: 0 });
    expect(rows.map((r) => [r.id, r.rank])).toEqual([
      ['p1', 1],
      ['p0', 2],
      ['p2', 2],
      ['p3', 4],
    ]);
    expect(winners(standings(players(2), { p0: 3, p1: 3 }))).toEqual(['p0', 'p1']);
    expect(winners(standings(players(2), {}))).toEqual([]);
  });
});

describe('rng and deal', () => {
  it('is repeatable', () => {
    expect(shuffle([1, 2, 3, 4, 5], seeded(4))).toEqual(shuffle([1, 2, 3, 4, 5], seeded(4)));
  });
  it('deals fresh items before recent ones', () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ id: String(i) }));
    const recent = new Set(['0', '1', '2', '3', '4', '5', '6', '7']);
    const got = deal(items, 3, { ...ctx, content: { ...ctx.content, recent } }).map((i) => i.id);
    expect(got.slice(0, 2).sort()).toEqual(['8', '9']);
    expect(got).toHaveLength(3);
  });
  it('never deals what the room has seen, by id or wording, while anything else is left', () => {
    const items = [
      ...Array.from({ length: 6 }, (_, i) => ({ id: String(i), text: `Prompt ${i}`, hard: i > 3 })),
      { id: 'copy', text: 'The prompt 0!', hard: false },
    ];
    const used = new Set(['1', '0']);
    const easy = (i: { hard: boolean }) => !i.hard;
    const ids = (n: number, wider?: () => boolean) =>
      deal(items, n, { ...ctx, used }, easy, wider).map((i) => i.id);
    expect(ids(2).sort()).toEqual(['2', '3']);
    expect(
      ids(4, () => true)
        .slice(2)
        .sort(),
    ).toEqual(['4', '5']);
    // All seen: the one from longest ago comes back first.
    expect(ids(4).slice(2)).toEqual(['1', '0']);
  });
});

describe('room', () => {
  it('joins players with unique names and colours, refuses kicked ones', () => {
    let room = run(
      newRoom('ABCD'),
      { type: 'join', id: 'a', name: '  Sam  ' },
      { type: 'join', id: 'b', name: 'sam' },
      { type: 'join', id: 'a', name: 'again' },
    );
    expect(room.players.map((p) => [p.name, p.color])).toEqual([
      ['Sam', 0],
      ['sam 2', 1],
    ]);
    room = run(room, { type: 'kick', id: 'a' }, { type: 'join', id: 'a', name: 'Sam' });
    expect(room.players.map((p) => p.id)).toEqual(['b']);
    expect(run(room, { type: 'join', id: 'c', name: 'Cy' }).players[1]!.color).toBe(0);
  });

  it('needs enough players to start', () => {
    const room = run(roomWith(2), { type: 'select', game: 'quip' }, { type: 'start' });
    expect(room.game).toBeNull();
    const started = run(roomWith(3), { type: 'select', game: 'quip' }, { type: 'start' }, { type: 'skip' });
    expect(started.game?.id).toBe('quip');
  });

  it('validates settings', () => {
    const room = roomWith(3);
    expect(run(room, { type: 'setting', game: 'quip', key: 'rounds', value: 3 }).settings.quip).toEqual({
      rounds: 3,
    });
    expect(run(room, { type: 'setting', game: 'quip', key: 'rounds', value: 99 })).toBe(room);
    expect(run(room, { type: 'setting', game: 'quip', key: 'nope', value: 1 })).toBe(room);
  });

  it('ignores actions from players outside the game', () => {
    let room = run(roomWith(3), { type: 'select', game: 'bluff' }, { type: 'start' }, { type: 'skip' });
    room = run(room, { type: 'join', id: 'late', name: 'Late' });
    const before = room;
    expect(run(room, { type: 'play', from: 'late', action: { type: 'lie', text: 'x' } })).toBe(before);
  });

  it('advances on the timer, not while paused, and shifts the deadline on resume', () => {
    let room = run(roomWith(2), { type: 'select', game: 'bluff' }, { type: 'start' }, { type: 'skip' });
    const deadline = room.game!.state.deadline!;
    room = reduceRoom(room, { type: 'pause' }, modules, ctx.at(deadline - 1000));
    expect(reduceRoom(room, { type: 'tick' }, modules, ctx.at(deadline + 5000))).toBe(room);
    room = reduceRoom(room, { type: 'resume' }, modules, ctx.at(deadline + 5000));
    expect(room.game!.state.deadline).toBe(deadline + 6000);
    room = reduceRoom(room, { type: 'tick' }, modules, ctx.at(deadline + 6000));
    expect((room.game!.state as unknown as { phase: string }).phase).toBe('pick');
  });

  it('skips, records results and Game Night wins, then returns to the lobby', () => {
    let room = run(
      roomWith(2),
      { type: 'select', game: 'bluff' },
      { type: 'setting', game: 'bluff', key: 'questions', value: 4 },
      { type: 'start' },
      { type: 'skip' },
    );
    for (let i = 0; i < 40 && !room.game!.over; i++) room = run(room, { type: 'skip' });
    expect(room.game!.over).toBe(true);
    expect(room.result?.game).toBe('bluff');
    room = run(room, { type: 'lobby' });
    expect(room.game).toBeNull();
    expect(room.players).toHaveLength(2);
    const next = run(room, { type: 'select', game: 'reverse' }, { type: 'start' }, { type: 'skip' });
    expect(next.game?.id).toBe('reverse');
  });

  it('explains a game the first time only, and starts once everyone is ready', () => {
    let room = run(roomWith(2), { type: 'select', game: 'bluff' }, { type: 'start' });
    expect(room.tutorial?.game).toBe('bluff');
    expect(room.game).toBeNull();
    room = run(room, { type: 'addBot', id: 'bot', name: 'Bot' }, { type: 'ready', id: 'p0' });
    expect(room.game).toBeNull();
    room = run(room, { type: 'ready', id: 'p1' });
    expect(room.game?.id).toBe('bluff');
    expect(room.tutorial).toBeNull();
    room = run(room, { type: 'lobby' }, { type: 'start' });
    expect(room.game?.id).toBe('bluff');
    // Backing out of it doesn't count as having seen it; running out of time does.
    room = run(room, { type: 'lobby' }, { type: 'select', game: 'reverse' }, { type: 'start' });
    room = run(room, { type: 'lobby' }, { type: 'start' });
    expect(room.tutorial?.game).toBe('reverse');
    room = reduceRoom(room, { type: 'tick' }, modules, ctx.at(room.tutorial!.deadline));
    expect(room.game?.id).toBe('reverse');
  });

  it('never repeats a prompt in a room, however games end', () => {
    for (const game of ['quip', 'bluff', 'sketch', 'oddone', 'hottakes', 'doodle'] as const) {
      let room = run(roomWith(3), { type: 'select', game }, { type: 'start' }, { type: 'skip' });
      const shown: string[] = [];
      for (let round = 0; round < 3; round++) {
        // Two games abandoned part way, one finished.
        for (let i = 0; i < (round < 2 ? 3 : 60) && !room.game!.over; i++) room = run(room, { type: 'skip' });
        shown.push(...modules[game].used(room.game!.state));
        expect(room.used, game).toEqual(expect.arrayContaining(shown));
        room = run(room, { type: 'lobby' }, { type: 'start' });
      }
      expect(shown.length, game).toBeGreaterThan(3);
      expect(new Set(shown).size, game).toBe(shown.length);
    }
  });

  it('gives players the look they pick, unless someone has it', () => {
    let room = run(
      newRoom('ABCD'),
      { type: 'join', id: 'a', name: 'A', look: { char: 4, color: 2, bg: 1 } },
      { type: 'join', id: 'b', name: 'B', look: { char: 4, color: 2 } },
      { type: 'join', id: 'c', name: 'C', look: { char: 999, color: 'red', bg: -1 } },
    );
    expect(room.players[0]).toMatchObject({ char: 4, color: 2, bg: 1 });
    // B gets another woman and the next colour; C's nonsense is ignored.
    expect(room.players[1]).toMatchObject({ char: 1, color: 3, bg: 0 });
    expect(room.players[2]).toMatchObject({ char: 0, color: 0, bg: 0 });
    expect(run(room, { type: 'look', id: 'c', look: { char: 4 } })).toBe(room);
    room = run(room, { type: 'look', id: 'c', look: { char: 7, color: 2 } });
    expect(room.players[2]).toMatchObject({ char: 7, color: 0 });
  });

  it('has one player in charge at most, never a bot, and not without a TV', () => {
    let room = run(roomWith(2), { type: 'addBot', id: 'bot', name: 'Bot' });
    expect(run(room, { type: 'controller', id: 'bot' })).toBe(room);
    room = run(room, { type: 'controller', id: 'p1' });
    expect(room.controller).toBe('p1');
    expect(run(room, { type: 'kick', id: 'p1' }).controller).toBeNull();
    const phones = run(newRoom('ABCD', true), { type: 'join', id: 'a', name: 'A' });
    expect(run(phones, { type: 'controller', id: 'a' })).toBe(phones);
  });
});
