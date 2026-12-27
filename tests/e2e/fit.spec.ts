import { expect, test, type Page } from '@playwright/test';
import { GAME_IDS } from '../../src/games/registry';

// The TV is often a laptop plugged into a screen, with nobody there to scroll: every screen of
// every game must fit, with ten players, long names and the longest answers.
// eslint-disable-next-line no-empty-pattern -- Playwright passes fixtures first; none are needed here.
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'one TV, no phones'));

const SIZES = [
  { width: 1280, height: 640 }, // a small laptop, minus the browser's own bars
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

interface Host {
  room: { game: { state: Record<string, unknown>; over: boolean } | null; players: { id: string }[] };
  dispatch(action: unknown): void;
}
type Gn = typeof window & { __gn: { host: Host } };

/** Anything on the TV that sticks out of the window (or can be scrolled to). */
const overflowing = (tv: Page) =>
  tv.evaluate(() => {
    const out: string[] = [];
    const W = innerWidth;
    const H = innerHeight;
    const doc = document.documentElement;
    if (doc.scrollHeight > H + 1 || doc.scrollWidth > W + 1)
      out.push(`page ${doc.scrollWidth}×${doc.scrollHeight}`);
    for (const el of document.querySelectorAll(
      '.gn-tv-frame :is(h1,h2,h3,p,b,small,li,article,button,canvas,select,.gn-avatar,.gn-author,.gn-waiting,.gn-share,.gn-timer)',
    )) {
      if (el.closest('[aria-hidden], .gn-dubs')) continue;
      const r = el.getBoundingClientRect();
      if (r.width && (r.bottom > H + 2 || r.right > W + 2 || r.top < -2 || r.left < -2))
        out.push(
          `${el.tagName}.${el.className} “${el.textContent!.slice(0, 30)}” ${Math.round(r.top)}–${Math.round(r.bottom)}`,
        );
    }
    return out.slice(0, 5);
  });

async function check(tv: Page, screen: string): Promise<void> {
  for (const size of SIZES) {
    await tv.setViewportSize(size);
    await tv.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect(await overflowing(tv), `${screen} at ${size.width}×${size.height}`).toEqual([]);
  }
}

/** Every player does whatever the phase asks for (the rules turn away what doesn't apply). */
const playAll = (tv: Page) =>
  tv.evaluate(() => {
    const { host } = (window as Gn).__gn;
    const ids = host.room.players.map((p) => p.id);
    const phase = host.room.game!.state.phase;
    const step = host.room.game!.state.step;
    const line = (n: number) =>
      `${n} An unreasonably long answer about my neighbour’s emotional support alligator, Kevin`;
    const drawing = [{ c: 1, s: 2, p: [40, 40, 200, 220, 340, 60] }];
    for (const [i, from] of ids.entries()) {
      const next = ids[(i + 1) % ids.length];
      const actions = [
        ...ids.map((_, m) => ({ type: 'answer', matchup: m, text: line(i) })),
        ...['lie', 'caption', 'clue', 'guess', 'write'].map((type) => ({ type, text: line(i) })),
        { type: 'draw', drawing },
        {
          type: 'lockIn',
          words: [0, 1, 2].map((w) => ({ text: `incomprehensibly${i}${w}`, clip: `clip-${i}-${w}` })),
        },
        ...ids.flatMap((_, n) => [
          { type: 'vote', choice: n },
          { type: 'vote', choices: [n, (n + 1) % ids.length] },
          { type: 'vote', option: n },
        ]),
        { type: 'vote', player: next },
        ...ids.map((_, n) => ({ type: 'pick', option: n })),
        { type: 'pick', player: ids[i % 2] },
      ];
      for (const action of actions) {
        // Once everyone's done the phase moves on by itself: leave the next one to be looked at.
        const now = host.room.game!.state;
        if (now.phase !== phase || now.step !== step) return;
        host.dispatch({ type: 'play', from, action });
      }
    }
  });

for (const game of GAME_IDS)
  test(`${game} fits the TV on every screen`, async ({ page: tv }) => {
    test.setTimeout(90_000);
    await tv.emulateMedia({ reducedMotion: 'reduce' }); // measure where things end up
    await tv.goto('/?net=local');
    await tv.getByTestId('host').click();
    await expect(tv.getByTestId('room-code')).toBeVisible();
    await tv.evaluate((id) => {
      const { host } = (window as Gn).__gn;
      for (let i = 0; i < 10; i++)
        host.dispatch({ type: 'join', id: `player-${i}`, name: `Wilhelmina M${i}` });
      host.dispatch({ type: 'select', game: id });
      host.dispatch({ type: 'controller', id: 'player-1' });
    }, game);
    await check(tv, 'lobby');
    await tv.getByTestId('start-game').click();
    await check(tv, 'tutorial');
    await tv.getByTestId('tutorial-skip').click();

    const seen = new Map<string, number>();
    for (let i = 0; i < 90; i++) {
      const at = await tv.evaluate(() => {
        const g = (window as Gn).__gn.host.room.game!;
        return {
          over: g.over,
          key: JSON.stringify([g.state, g.over]),
          phase: String(g.state.phase),
          full: g.state.shown === 6 || !!g.state.hasFinal,
        };
      });
      if (at.over) break;
      const times = (seen.get(at.phase) ?? 0) + 1;
      seen.set(at.phase, times);
      // The first two of a kind, and the last chain or final round, which are the fullest.
      if (times <= 2 || at.full) await check(tv, `${game} ${at.phase}`);
      await playAll(tv);
      const moved = await tv.evaluate(() => {
        const g = (window as Gn).__gn.host.room.game!;
        return JSON.stringify([g.state.phase, g.state.step]);
      });
      if (moved === JSON.stringify([at.phase, (JSON.parse(at.key) as [{ step?: number }])[0].step ?? null]))
        await tv.getByTestId('skip').click();
    }
    await expect(tv.getByTestId('winner')).toBeVisible();
    await check(tv, 'results');
  });
