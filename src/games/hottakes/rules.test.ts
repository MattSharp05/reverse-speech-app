import { describe, expect, it } from 'vitest';
import { players, testCtx } from '../../test/fixtures';
import { hotTakes, MAJORITY_POINTS } from './rules';

function setup() {
  const ctx = testCtx(8);
  return { ctx, s: hotTakes.init(players(3), hotTakes.defaults, ctx) };
}

describe('hot takes', () => {
  it('asks only “who” questions: there is no rating, by setting or by action', () => {
    expect(hotTakes.settings.map((d) => d.key)).toEqual(['questions', 'answerSecs', 'maturity']);
    const { ctx, s } = setup();
    expect(s.questions).toHaveLength(hotTakes.defaults.questions);
    expect(hotTakes.act(s, 'p0', { type: 'rate', own: 3, guess: 3 }, ctx)).toBe(s);
  });

  it('points for picking who the group picked', () => {
    const { ctx, s: s0 } = setup();
    let s = hotTakes.act(s0, 'p0', { type: 'pick', player: 'p1' }, ctx);
    expect(hotTakes.act(s, 'p0', { type: 'pick', player: 'p2' }, ctx)).toBe(s); // once
    expect(hotTakes.act(s, 'p1', { type: 'pick', player: 'nobody' }, ctx)).toBe(s);
    s = hotTakes.act(s, 'p1', { type: 'pick', player: 'p1' }, ctx); // yourself is fine
    s = hotTakes.act(s, 'p2', { type: 'pick', player: 'p0' }, ctx);
    expect(s.phase).toBe('reveal');
    // p1 got two picks: p0 and p1 read the room, p2 didn't.
    expect(s.scores).toEqual({ p0: MAJORITY_POINTS, p1: MAJORITY_POINTS, p2: 0 });
  });

  it('keeps answers hidden until the reveal, and ends', () => {
    const { ctx, s: s0 } = setup();
    const s = hotTakes.act(s0, 'p0', { type: 'pick', player: 'p1' }, ctx);
    expect((hotTakes.view(s) as { picks: unknown }).picks).toBeNull();
    let t = s;
    while (!hotTakes.done(t)) t = hotTakes.advance(t, ctx);
  });
});
