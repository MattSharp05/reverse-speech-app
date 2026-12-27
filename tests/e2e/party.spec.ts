import { expect, test, type Page } from '@playwright/test';
import { hostState, hurry, openRoom, skipToResults, skipTutorial, startGame } from './gamenight';

// How a room runs around the games: looks, who's in charge, how-to-play, time running out, music.
// eslint-disable-next-line no-empty-pattern -- Playwright passes fixtures first; none are needed here.
test.beforeEach(({}, info) =>
  test.skip(info.project.name !== 'desktop', 'TV + phones run in the desktop project'),
);

const sounding = (tv: Page) =>
  tv.evaluate(() => (window as unknown as { __music: { sounding(): string[] } }).__music.sounding());

test('players choose their character, colour and background before joining, and can change them', async ({
  context,
}) => {
  const { tv, phones, code } = await openRoom(context, ['Ann']);
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.goto(`/?net=local&join=${code}`);
  await phone.getByTestId('join-name').fill('Bo');
  await phone.getByTestId('char-12').click();
  await phone.getByTestId('color-9').click();
  await phone.getByTestId('bg-3').click();
  await expect(phone.getByTestId('join-name')).toHaveValue('Bo');
  await phone.getByTestId('join').click();
  await expect(phone.getByTestId('phone-lobby')).toBeVisible();
  type Room = { players: { name: string; char: number; color: number; bg: number }[] };
  const players = async () => (await hostState<Room>(tv)).players;
  expect((await players())[1]).toMatchObject({ name: 'Bo', char: 12, color: 9, bg: 3 });

  // In the lobby: what someone else has can't be picked.
  await phones[0]!.getByTestId('change-look').click();
  await expect(phones[0]!.getByTestId('char-12')).toBeDisabled();
  await expect(phones[0]!.getByTestId('color-9')).toBeDisabled();
  await phones[0]!.getByTestId('char-20').click();
  await expect.poll(async () => (await players())[0]!.char).toBe(20);
  await phones[0]!.getByTestId('rename-input').fill('Annie');
  await phones[0]!.getByRole('button', { name: 'Rename' }).click();
  await expect(tv.getByTestId('players')).toContainText('Annie');
});

test('a player put in charge runs the room from their phone', async ({ context }) => {
  const { tv, phones } = await openRoom(context, ['Ann', 'Bo']);
  const [ann, bo] = phones as [Page, Page];
  await expect(ann.getByTestId('start-game')).toHaveCount(0);
  await tv.getByTestId('remote-Ann').click();
  await expect(ann.getByTestId('in-charge')).toBeVisible();
  await expect(bo.getByTestId('phone-lobby')).toContainText('Ann is picking a game');

  await ann.getByTestId('card-bluff').click();
  await ann.getByTestId('setting-questions').selectOption('4');
  await ann.getByTestId('start-game').click();
  await expect(tv.getByTestId('tutorial')).toBeVisible();
  await ann.getByTestId('tutorial-skip').click();
  await expect(ann.getByTestId('lie-input')).toBeVisible();
  await expect(bo.getByTestId('skip')).toHaveCount(0);
  await ann.getByTestId('pause').click();
  await expect.poll(async () => (await hostState<{ paused: unknown }>(tv)).paused).toBeTruthy();
  await ann.getByTestId('resume').click();
  await ann.getByTestId('skip').click();
  await expect(tv.getByTestId('option').first()).toBeVisible();
  await skipToResults(tv);
  await expect(bo.getByTestId('play-again')).toHaveCount(0);
  await ann.getByTestId('play-again').click();
  // Known by now: no how-to-play the second time.
  await expect(ann.getByTestId('lie-input')).toBeVisible();
});

test('how to play shows once per game, and starts when everyone has got it', async ({ context }) => {
  const { tv, phones } = await openRoom(context, ['Ann', 'Bo']);
  await tv.getByTestId('card-bluff').click();
  await tv.getByTestId('start-game').click();
  await expect(tv.getByTestId('tutorial').locator('li')).toHaveCount(3);
  await phones[0]!.getByTestId('got-it').click();
  await expect(phones[0]!.getByTestId('got-it')).toContainText('Waiting for 1');
  await phones[1]!.getByTestId('got-it').click();
  await expect(phones[0]!.getByTestId('lie-input')).toBeVisible();
  tv.once('dialog', (d) => void d.accept());
  await tv.getByTestId('end-game').click();
  await tv.getByTestId('start-game').click();
  await expect(phones[0]!.getByTestId('lie-input')).toBeVisible();
});

test('time up sends whatever is typed', async ({ context }) => {
  const { tv, phones } = await openRoom(context, ['Ann', 'Bo', 'Cy']);
  await startGame(tv, 'bluff');
  await phones[0]!.getByTestId('lie-input').fill('half a thought');
  await hurry(tv, 4_000);
  await expect(tv.getByTestId('option').filter({ hasText: /half a thought/i })).toHaveCount(1, {
    timeout: 10_000,
  });

  // Quip Battle has two boxes, one after the other; the second is only half written.
  tv.once('dialog', (d) => void d.accept());
  await tv.getByTestId('end-game').click();
  await startGame(tv, 'quip');
  await tv.getByTestId('skip').click(); // the intro
  await phones[1]!.getByTestId('answer-input').fill('sent by hand');
  await phones[1]!.getByTestId('answer-submit').click();
  await expect(phones[1]!.getByTestId('answer-input')).toHaveValue('');
  await phones[1]!.getByTestId('answer-input').fill('left in the box');
  await hurry(tv, 4_000);
  await expect
    .poll(async () => JSON.stringify((await hostState<{ game: unknown }>(tv)).game), { timeout: 10_000 })
    .toMatch(/sent by hand.*left in the box|left in the box.*sent by hand/);
});

test('music never plays over itself: Play again cuts the winner’s fanfare', async ({ context }) => {
  const { tv } = await openRoom(context, ['Ann', 'Bo', 'Cy']);
  await expect.poll(() => sounding(tv)).toEqual(['lobby']);
  await startGame(tv, 'hottakes', { questions: '6' });
  await expect.poll(() => sounding(tv)).toEqual(['hottakes-answer']);
  for (let round = 0; round < 2; round++) {
    await skipToResults(tv);
    await expect.poll(() => sounding(tv)).toEqual(['scores', 'winner']);
    await tv.getByTestId('play-again').click();
    await expect.poll(() => sounding(tv), { timeout: 2_000 }).toEqual(['hottakes-answer']);
  }
  await skipToResults(tv);
  await expect.poll(() => sounding(tv)).toEqual(['scores', 'winner']);
  await tv.getByTestId('to-lobby').click();
  await expect.poll(() => sounding(tv), { timeout: 2_000 }).toEqual(['lobby']);

  // Tapping through a whole game never leaves more than one track and one sting going.
  await tv.getByTestId('card-bluff').click();
  await tv.getByTestId('start-game').click();
  await skipTutorial(tv);
  for (let i = 0; i < 12; i++) {
    await tv.getByTestId('skip').click();
    const now = await sounding(tv);
    expect(now.length, now.join()).toBeLessThanOrEqual(2);
    expect(new Set(now).size).toBe(now.length);
  }

  // A second room in another tab takes the music over; the first goes quiet.
  const other = await context.newPage();
  await other.goto('/?net=local');
  await other.getByTestId('host').click();
  await expect.poll(() => sounding(other)).toEqual(['lobby']);
  await expect.poll(() => sounding(tv)).toEqual([]);
});
