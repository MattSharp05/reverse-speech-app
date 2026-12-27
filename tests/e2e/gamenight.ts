import { expect, type BrowserContext, type Page } from '@playwright/test';

/** A TV page (desktop size) hosting a room, and `names.length` phone pages joined to it. */
export async function openRoom(
  context: BrowserContext,
  names: string[],
): Promise<{ tv: Page; phones: Page[]; code: string }> {
  const tv = await context.newPage();
  await tv.setViewportSize({ width: 1440, height: 900 });
  await tv.goto('/?net=local');
  await tv.getByTestId('host').click();
  const code = (await tv.getByTestId('room-code').textContent())!.trim();
  const phones: Page[] = [];
  for (const [i, name] of names.entries()) {
    const phone = await context.newPage();
    await phone.setViewportSize({ width: 390, height: 844 });
    if (i === 0) {
      // The first player scans the QR code: its link carries the room code.
      const link = await tv.locator('[data-qr]').getAttribute('data-qr');
      await phone.goto(link!);
      await expect(phone.getByTestId('join-code')).toHaveValue(code);
    } else {
      await phone.goto('/?net=local');
      await phone.getByTestId('join-start').click();
      await phone.getByTestId('join-code').fill(code.toLowerCase());
    }
    await phone.getByTestId('join-name').fill(name);
    await phone.getByTestId('join').click();
    await expect(phone.getByTestId('phone-lobby')).toBeVisible();
    phones.push(phone);
  }
  await expect(tv.getByTestId('players').locator('li')).toHaveCount(names.length);
  return { tv, phones, code };
}

/** The TV's room state (the host's own, for checks only). */
export async function hostState<T = Record<string, unknown>>(tv: Page): Promise<T> {
  return tv.evaluate(() => {
    const gn = (window as unknown as { __gn: { host: { room: unknown } } }).__gn;
    return JSON.parse(JSON.stringify(gn.host.room));
  }) as Promise<T>;
}

export async function startGame(
  tv: Page,
  game: string,
  settings: Record<string, string> = {},
): Promise<void> {
  await tv.getByTestId(`card-${game}`).click();
  for (const [key, value] of Object.entries(settings))
    await tv.getByTestId(`setting-${key}`).selectOption(value);
  await tv.getByTestId('start-game').click();
  await skipTutorial(tv);
}

/** Starts the game without waiting for everyone to have read how to play. */
export async function skipTutorial(page: Page): Promise<void> {
  await page.getByTestId('tutorial-skip').click();
  await expect(page.getByTestId('tutorial')).toHaveCount(0);
}

/** Brings the current phase's deadline forward to `ms` from now. */
export async function hurry(tv: Page, ms: number): Promise<void> {
  await tv.evaluate((left) => {
    interface Host {
      room: { game: { state: object } };
      dispatch(action: unknown): void;
    }
    const { host } = (window as unknown as { __gn: { host: Host } }).__gn;
    const { room } = host;
    host.room = {
      ...room,
      game: { ...room.game, state: { ...room.game.state, deadline: Date.now() + left } },
    };
    host.dispatch({ type: 'join', id: 'late-comer', name: 'Late' }); // any change is sent to everyone
  }, ms);
}

/** Skips phases until the results screen shows. */
export async function skipToResults(tv: Page): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if (await tv.getByTestId('winner').isVisible()) return;
    await tv.getByTestId('skip').click();
  }
  await expect(tv.getByTestId('winner')).toBeVisible();
}

/** Phones only: a host phone that also plays, and friends' phones joined to it. */
export async function openPhonesRoom(
  context: BrowserContext,
  names: string[],
): Promise<{ host: Page; friends: Page[]; code: string }> {
  const host = await context.newPage();
  await host.setViewportSize({ width: 390, height: 844 });
  host.on('dialog', (d) => void d.accept());
  await host.goto('/?net=local');
  await host.getByTestId('phones-only').click();
  await host.getByTestId('host-name').fill('Hostie');
  await host.getByTestId('create-phones').click();
  await expect(host.getByTestId('host-lobby')).toBeVisible();
  const code = (await host.getByTestId('room-code').textContent())!.trim();
  const friends: Page[] = [];
  for (const name of names) {
    const phone = await context.newPage();
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(`/?net=local&join=${code}`);
    await phone.getByTestId('join-name').fill(name);
    await phone.getByTestId('join').click();
    await expect(phone.getByTestId('phone-lobby')).toBeVisible();
    friends.push(phone);
  }
  await expect(host.getByTestId('players').locator('li')).toHaveCount(names.length + 1);
  return { host, friends, code };
}
