import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { PublicRoom } from '../../net/gnProtocol';
import type { GameId } from '../../platform/module';
import { modules } from '../../games/registry';
import { HURRY_MS, HURRY_VOTE_MS, sceneFor, tickTimes, trackAt } from './music';

const room = (
  id: GameId | null,
  phase = '',
  extra: Partial<NonNullable<PublicRoom['game']>> = {},
): PublicRoom => ({
  code: 'ABCD',
  players: [],
  kicked: [],
  selected: 'quip',
  game: id ? { id, n: 1, players: [], over: false, paused: false, view: { phase }, ...extra } : null,
  result: null,
  wins: {},
  phonesOnly: false,
  controller: null,
  tutorial: null,
});

describe('music scenes', () => {
  it('plays the lobby track between games and the scores track on the results screen', () => {
    expect(sceneFor(room(null)).track).toBe('lobby');
    expect(sceneFor(room('quip', 'done', { over: true })).track).toBe('scores');
    expect(sceneFor(room('quip', 'scores')).track).toBe('scores');
  });

  it('gives every game its own answering and voting music', () => {
    expect(sceneFor(room('quip', 'answer')).track).toBe('quip-answer');
    expect(sceneFor(room('quip', 'vote')).track).toBe('quip-vote');
    expect(sceneFor(room('quip', 'result')).track).toBe('quip-vote');
    expect(sceneFor(room('bluff', 'lie')).track).toBe('bluff-answer');
    expect(sceneFor(room('bluff', 'pick')).track).toBe('bluff-vote');
    expect(sceneFor(room('sketch', 'draw')).track).toBe('sketch-answer');
    expect(sceneFor(room('oddone', 'clue')).track).toBe('oddone-answer');
    expect(sceneFor(room('hottakes', 'reveal')).track).toBe('hottakes-vote');
    expect(sceneFor(room('doodle', 'guess')).track).toBe('doodle-answer');
    expect(sceneFor(room('doodle', 'show')).track).toBe('doodle-vote');
    expect(sceneFor(room('reverse', 'guess')).track).toBe('reverse-vote');
  });

  it('has every file it can ask for', () => {
    const games = (Object.keys(modules) as GameId[]).flatMap((id) => [`${id}-answer`, `${id}-vote`]);
    for (const name of [...games, 'lobby', 'scores', 'urgent', 'reveal', 'winner', 'drumroll', 'timeup'])
      expect(existsSync(`public/music/${name}.mp3`), name).toBe(true);
  });

  it('hurries near the deadline: 10 s for answers, 5 s for votes, never on results or while paused', () => {
    const answer = sceneFor(room('quip', 'answer'));
    expect(trackAt(answer, HURRY_MS + 1)).toBe('quip-answer');
    expect(trackAt(answer, HURRY_MS)).toBe('urgent');
    expect(trackAt(answer, 0)).toBe('quip-answer');
    const vote = sceneFor(room('quip', 'vote'));
    expect(trackAt(vote, HURRY_VOTE_MS + 1)).toBe('quip-vote');
    expect(trackAt(vote, HURRY_VOTE_MS)).toBe('urgent');
    expect(trackAt(sceneFor(room('quip', 'result')), 1000)).toBe('quip-vote');
    expect(trackAt(sceneFor(room('quip', 'answer', { paused: true })), 1000)).toBe('quip-answer');
  });

  it('ticks every second, then twice a second from 5', () => {
    expect(tickTimes(10)).toEqual([10, 9, 8, 7, 6, 5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1, 0.5]);
    expect(tickTimes(1.2)).toEqual([1, 0.5]);
  });

  it('keeps under Reverse’s recordings, and off when the host is a phone with a microphone', () => {
    expect(sceneFor(room('reverse', 'guess')).level).toBeLessThan(0.5);
    const phones = { ...room('reverse', 'record'), phonesOnly: true };
    expect(sceneFor(phones)).toMatchObject({ level: 0, hurryMs: 0 });
    expect(sceneFor({ ...room('quip', 'answer'), phonesOnly: true }).level).toBe(1);
  });
});
