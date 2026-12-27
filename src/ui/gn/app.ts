import { onClip } from '../../audio/clips';
import { stopPlayback, unlock } from '../../audio/engine';
import {
  customPacks,
  loadLibrary,
  parseCsvPack,
  parsePack,
  rememberUsed,
  saveCustomPacks,
} from '../../content/library';
import type { ContentLibrary, Pack } from '../../content/schema';
import { GAME_IDS, modules } from '../../games/registry';
import { onlineAvailable, openChannel } from '../../net/channel';
import type { ControlAction, ControlView, GnMessage, PublicPlayer, PublicRoom } from '../../net/gnProtocol';
import { bridge } from '../../net/bridge';
import { HostRoom } from '../../net/host';
import { PlayerClient } from '../../net/player';
import { BG_COUNT, CHAR_COUNT, charOf, cleanLook, COLOR_COUNT, type Look } from '../../platform/look';
import type { GameId } from '../../platform/module';
import { MAX_PLAYERS } from '../../platform/room';
import { h, toast } from '../dom';
import { refreshClipButtons, setClipOwner } from '../widgets';
import { gameIconSvg, guestSvg } from './cast';
import {
  avatar,
  BACKGROUNDS,
  clearAutoSubmits,
  colorOf,
  draftInput,
  drafts,
  drawn,
  dubs,
  GAMES,
  nameTag,
  newGame,
  PLAYER_COLORS,
  playerMap,
  startTicker,
  swap,
  timer,
  waitingRow,
} from './core';
import { bluffUi } from './games/bluff';
import { phoneNote, setMe } from './games/common';
import { quipUi } from './games/quip';
import { reverseUi } from './games/reverse';
import { sketchUi } from './games/sketch';
import { oddOneUi } from './games/oddone';
import { hotTakesUi } from './games/hottakes';
import { doodleUi } from './games/doodle';
import type { GameUi } from './games/types';
import { qrSvg } from './qr';
import { fitScreen } from './fit';
import { music, sceneFor } from './music';
import { buzz, isMuted, play, setMuted, unlockSound } from './sound';
import { tutorialSteps } from './tutorial';

const UIS: Record<GameId, GameUi> = {
  reverse: reverseUi,
  quip: quipUi,
  bluff: bluffUi,
  sketch: sketchUi,
  oddone: oddOneUi,
  hottakes: hotTakesUi,
  doodle: doodleUi,
};

/** Room codes: no look-alike characters (from kart-racer's `ROOM_CODE_ALPHABET`). */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () =>
  Array.from({ length: 4 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');
export const cleanGnCode = (text: string) =>
  text
    .toUpperCase()
    .split('')
    .filter((c) => CODE_ALPHABET.includes(c))
    .join('')
    .slice(0, 4);

const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Private mode.
    }
  },
};
const safeStorage: Pick<Storage, 'getItem' | 'setItem'> = {
  getItem: (k) => store.get(k),
  setItem: (k, v) => store.set(k, v),
};
/**
 * A phone's identity lives in this tab's session storage: it survives a refresh (same player,
 * same seat) while two tabs of one browser are two players.
 */
const tabStorage: Pick<Storage, 'getItem' | 'setItem'> = {
  getItem: (k) => {
    try {
      return sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem: (k, v) => {
    try {
      sessionStorage.setItem(k, v);
    } catch {
      // Private mode.
    }
  },
};

/** The look this phone picked last time, or a random one to start from. */
function savedLook(): Look {
  const random = (n: number) => Math.floor(Math.random() * n);
  let saved: Partial<Look> = {};
  try {
    saved = cleanLook(JSON.parse(tabStorage.getItem('gn:look') ?? store.get('gn:look') ?? 'null'));
  } catch {
    // Start fresh.
  }
  return { char: random(CHAR_COUNT), color: random(COLOR_COUNT), bg: 0, ...saved };
}

function saveLook(look: Partial<Look>): void {
  const value = JSON.stringify({ ...savedLook(), ...look });
  store.set('gn:look', value);
  tabStorage.setItem('gn:look', value);
}

/** Running the room: the TV itself, a phones-only host, or the phone the TV put in charge. */
interface Controls extends ControlView {
  send(action: ControlAction): void;
}

type View =
  | { name: 'home' }
  | { name: 'join'; code: string; phonesOnly?: boolean }
  | { name: 'busy'; text: string }
  | { name: 'tv' }
  | { name: 'phone' };

/** Game Night: the TV (host display) and the phone (controller) in one page. */
export class GameNight {
  private view: View = { name: 'home' };
  private host: HostRoom | null = null;
  private library: ContentLibrary | null = null;
  private client: PlayerClient | null = null;
  private readonly root: HTMLElement;
  private lastKey = '';
  private lastScene = '';
  private lastWorld = '';
  private lastPlayers = 0;
  private lastPhase = '';
  /** The game on screen (`PublicRoom.game.n`). */
  private lastGame = 0;
  /** The current phase's deadline, when players are racing it. */
  private lastTimed: number | null = null;
  private packsOpen = false;
  /** The phone lobby's name and character panel. */
  private lookOpen = false;

  constructor(root: HTMLElement) {
    document.body.classList.add('gn');
    this.root = h('main', { class: 'gn-root' });
    root.append(this.root);
    onClip(() => refreshClipButtons());
    music.onChange(() => this.host && this.render(true)); // never redraw a form being typed in
    // iPhones only allow sound from the end of a touch, so `pointerdown` alone isn't enough.
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'])
      document.addEventListener(type, () => {
        unlockSound();
        // Before a room opens, so the host's very first tap is what allows the music.
        music.resume(Boolean(this.host) || this.view.name === 'home' || this.view.name === 'join');
        void unlock().catch(() => undefined);
      });
    document.addEventListener('visibilitychange', () => !document.hidden && music.resume());
    addEventListener('resize', () => fitScreen(this.root));
    void document.fonts?.ready.then(() => fitScreen(this.root));
    (window as unknown as { __gn: unknown }).__gn = this;
    const params = new URLSearchParams(location.search);
    const tv = cleanGnCode(params.get('tv') ?? '');
    const join = cleanGnCode(params.get('join') ?? '');
    const phones = cleanGnCode(params.get('phones') ?? '');
    if (tv && store.get(`gn:host:${tv}`)) void this.hostRoom(tv);
    else if (phones && store.get(`gn:host:${phones}`))
      void this.hostPhones(tabStorage.getItem('gn:name') ?? store.get('gn:name') ?? 'Host', phones);
    else if (join && tabStorage.getItem(`gn:me:${join}`))
      void this.joinRoom(join, tabStorage.getItem('gn:name') ?? store.get('gn:name') ?? 'Player');
    else if (join) this.go({ name: 'join', code: join });
    else this.render();
  }

  private go(view: View): void {
    this.view = view;
    this.render(true);
  }

  private setUrl(key: 'tv' | 'join' | 'phones' | null, code?: string): void {
    const url = new URL(location.href);
    url.searchParams.delete('tv');
    url.searchParams.delete('join');
    url.searchParams.delete('phones');
    if (key && code) url.searchParams.set(key, code);
    history.replaceState(null, '', url);
  }

  // ---- Hosting -------------------------------------------------------------------------

  async hostRoom(code = newCode()): Promise<void> {
    if (!onlineAvailable()) return toast('Online play isn’t set up (Supabase env vars missing).');
    this.go({ name: 'busy', text: 'Setting up the room…' });
    try {
      this.library ??= await loadLibrary(safeStorage);
      const channel = await openChannel<GnMessage>(code, 'gn');
      this.host = await HostRoom.open({
        code,
        channel,
        content: this.library,
        storage: safeStorage,
        onUsed: (used) => rememberUsed(safeStorage, this.library!, used),
      });
    } catch {
      toast('Couldn’t create the room. Check your connection and try again.');
      return this.go({ name: 'home' });
    }
    music.claim();
    // The ticking clock in the music replaces the synthesized ticks.
    startTicker(Date.now, false);
    this.setUrl('tv', code);
    this.host.subscribe(() => this.render());
    this.lastPlayers = this.host.room.players.length;
    this.go({ name: 'tv' });
  }

  /**
   * Phones only: this phone hosts the room (rules, timers, bots) and plays in it too. Its
   * player talks to the host through a local bridge on the room's one channel.
   */
  async hostPhones(name: string, code = newCode()): Promise<void> {
    if (!onlineAvailable()) return toast('Online play isn’t set up (Supabase env vars missing).');
    store.set('gn:name', name);
    tabStorage.setItem('gn:name', name);
    this.go({ name: 'busy', text: 'Setting up the room…' });
    try {
      this.library ??= await loadLibrary(safeStorage);
      const link = bridge(await openChannel<GnMessage>(code, 'gn'));
      this.host = await HostRoom.open({
        code,
        channel: link.host,
        content: this.library,
        storage: safeStorage,
        phonesOnly: true,
        onUsed: (used) => rememberUsed(safeStorage, this.library!, used),
      });
      this.client = await PlayerClient.open({
        code,
        name,
        look: savedLook(),
        channel: link.player,
        storage: tabStorage,
      });
    } catch {
      toast('Couldn’t create the room. Check your connection and try again.');
      return this.go({ name: 'home' });
    }
    music.claim();
    setClipOwner(this.client.id);
    startTicker(Date.now, false);
    this.setUrl('phones', code);
    this.host.subscribe(() => this.render());
    this.client.subscribe(() => this.render());
    keepAwake();
    this.go({ name: 'phone' });
  }

  private closeRoom(): void {
    if (!confirm('Close this Game Night room? Everyone will be disconnected.')) return;
    this.client?.close();
    this.client = null;
    this.host?.close();
    this.host = null;
    music.stopAll();
    this.setUrl(null);
    this.go({ name: 'home' });
  }

  // ---- Joining -------------------------------------------------------------------------

  async joinRoom(code: string, name: string): Promise<void> {
    if (!onlineAvailable()) return toast('Online play isn’t set up (Supabase env vars missing).');
    store.set('gn:name', name);
    tabStorage.setItem('gn:name', name);
    this.go({ name: 'busy', text: `Joining room ${code}…` });
    try {
      const channel = await openChannel<GnMessage>(code, 'gn');
      this.client = await PlayerClient.open({
        code,
        name,
        look: savedLook(),
        channel,
        storage: tabStorage,
      });
    } catch {
      toast('Couldn’t connect. Check your internet and try again.');
      return this.go({ name: 'join', code });
    }
    setClipOwner(this.client.id);
    startTicker(() => this.client?.hostNow() ?? Date.now(), false);
    this.setUrl('join', code);
    this.client.subscribe(() => this.render());
    this.go({ name: 'phone' });
  }

  private leaveRoom(): void {
    this.client?.close();
    this.client = null;
    this.setUrl(null);
    this.go({ name: 'home' });
  }

  // ---- Rendering -----------------------------------------------------------------------

  private key(): string {
    if (this.view.name === 'tv' && this.host)
      return JSON.stringify([
        'tv',
        this.host.publicRoom(),
        this.packsOpen,
        isMuted(),
        music.blocked,
        this.host.room.settings,
      ]);
    if (this.view.name === 'phone' && this.client) {
      const c = this.client;
      const room = c.room;
      const game = room?.game;
      const view = game?.view as Record<string, unknown> | undefined;
      const { waiting: _w, scores: _s, gained: _g, ...phoneView } = view ?? {};
      return JSON.stringify([
        'phone',
        c.status,
        c.connected(),
        room?.players.find((p) => p.id === c.id),
        room?.players.length,
        room?.selected,
        game
          ? {
              id: game.id,
              over: game.over,
              paused: game.paused,
              mine: game.players.includes(c.id),
              phoneView,
            }
          : null,
        game?.over ? room?.result : null,
        c.slot?.view,
        c.slot?.control,
        room?.tutorial,
        room?.controller,
        room?.selected,
        !game ? room?.players : null,
        c.hasPending(),
        // Phones only: the stage shows others' progress, and the host phone has the controls.
        room?.phonesOnly ? room : null,
        this.host ? [this.host.room.settings, this.host.room.selected, music.blocked, isMuted()] : null,
      ]);
    }
    return JSON.stringify(this.view);
  }

  render(force = false): void {
    this.music();
    const key = this.key();
    if (!force && key === this.lastKey) return;
    this.lastKey = key;
    this.sounds();
    const n = (this.host?.publicRoom() ?? this.client?.room)?.game?.n ?? 0;
    if (n && n !== this.lastGame) {
      if (this.lastGame) newGame(); // nothing typed or drawn last game leaks into this one
      this.lastGame = n;
    }
    const scene = this.scene();
    const mode = this.view.name === 'tv' ? 'tv' : 'phone';
    // A new screen animates in; a re-render of the same one stays still.
    const world = this.world();
    this.root.className = `gn-root gn-${mode} world-${world}${scene === this.lastScene ? ' still' : ''}`;
    if (this.lastWorld && world !== this.lastWorld) this.wipe();
    this.lastWorld = world;
    if (scene !== this.lastScene) stopPlayback();
    this.lastScene = scene;
    clearAutoSubmits(); // the new screen registers its own
    swap(this.root, this.screen());
    fitScreen(this.root);
  }

  /** Whose colours the screen wears: a game's, or the lobby's. */
  private world(): string {
    if (this.view.name !== 'tv' && this.view.name !== 'phone') return 'lobby';
    const room = this.host?.publicRoom() ?? this.client?.room;
    return room?.game?.id ?? room?.tutorial?.game ?? 'lobby';
  }

  /** A circle opens onto the new world. Only for show: it never blocks a tap. */
  private wipe(): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    document.querySelector('.gn-wipe')?.remove();
    const el = h('div', { class: 'gn-wipe', 'aria-hidden': 'true' });
    el.addEventListener('animationend', () => el.remove());
    document.body.append(el);
  }

  /** What counts as a new screen (it animates in); re-renders of the same one stay put. */
  private scene(): string {
    const room = this.host?.publicRoom() ?? this.client?.room;
    const view = room?.game?.view as
      { phase?: string; round?: number; index?: number; current?: number; matchupIndex?: number } | undefined;
    return JSON.stringify([
      this.view.name,
      room?.tutorial?.game,
      room?.game?.n,
      room?.game?.over,
      view?.phase,
      view?.round,
      view?.index,
      view?.matchupIndex,
    ]);
  }

  /** The host's background music follows the game, and hurries when a timer runs low. */
  private music(): void {
    if (!this.host || !['tv', 'phone'].includes(this.view.name)) return music.stopAll();
    const room = this.host.publicRoom();
    const deadline = (room.game?.view as { deadline?: number | null } | undefined)?.deadline ?? null;
    music.update(sceneFor(room), deadline);
  }

  private sounds(): void {
    const room = this.host?.publicRoom();
    if (!room) return; // only the host makes sound: the TV, or the host's phone
    if (room.players.length > this.lastPlayers) play('join');
    this.lastPlayers = room.players.length;
    const phase = room.game
      ? `${room.game.n}:${room.game.over}:${(room.game.view as { phase?: string }).phase}`
      : room.tutorial
        ? 'tutorial'
        : '';
    const view = room.game?.view as { deadline?: number | null } | undefined;
    // The last moment's fanfare never plays on into the next one.
    if (phase !== this.lastPhase) music.newMoment();
    if (room.game && phase !== this.lastPhase) {
      // The clock ran out (nobody skipped, not everyone was done): a hit, then the reveal.
      const timeUp = this.lastTimed && Date.now() >= this.lastTimed;
      if (timeUp) music.sting('timeup');
      const after = timeUp ? 0.9 : 0;
      const p = (room.game.view as { phase?: string }).phase ?? '';
      if (room.game.over) music.sting('winner', after);
      else if (!this.lastPhase.startsWith(`${room.game.n}:`)) play('start');
      else if (/result|reveal/.test(p)) music.sting('reveal', after);
      else if ((room.game.id === 'oddone' && p === 'guess') || p === 'show') music.sting('drumroll', after);
      else if (!timeUp) play('phase');
    }
    this.lastPhase = phase;
    this.lastTimed = sceneFor(room).hurryMs ? (view?.deadline ?? null) : null;
  }

  private screen(): HTMLElement {
    switch (this.view.name) {
      case 'home':
        return this.home();
      case 'join':
        return this.view.phonesOnly ? this.phonesForm() : this.joinForm(this.view.code);
      case 'busy':
        return h(
          'div',
          { class: 'gn-center' },
          h('div', { class: 'gn-spinner' }),
          h('p', {}, this.view.text),
        );
      case 'tv':
        return this.tv();
      case 'phone':
        return this.phone();
    }
  }

  private logo(small = false): HTMLElement {
    return h(
      'div',
      { class: `gn-logo${small ? ' small' : ''}` },
      h('span', { class: 'gn-logo-mark', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i')),
      h('span', { class: 'gn-logo-text' }, 'Game Night'),
    );
  }

  private home(): HTMLElement {
    const phoneSized = matchMedia('(max-width: 700px)').matches;
    const hostBtn = h(
      'button',
      {
        class: `gn-btn ${phoneSized ? '' : 'primary'} big`,
        type: 'button',
        'data-testid': 'host',
        onclick: () => void this.hostRoom(),
      },
      'Host on this screen',
    );
    const joinBtn = h(
      'button',
      {
        class: `gn-btn ${phoneSized ? 'primary' : ''} big`,
        type: 'button',
        'data-testid': 'join-start',
        onclick: () => this.go({ name: 'join', code: '' }),
      },
      'Join on my phone',
    );
    const phonesBtn = h(
      'button',
      {
        class: 'gn-btn big',
        type: 'button',
        'data-testid': 'phones-only',
        onclick: () => this.go({ name: 'join', code: '', phonesOnly: true }),
      },
      'Phones only (no TV)',
    );
    return h(
      'div',
      { class: 'gn-home' },
      h(
        'section',
        { class: 'gn-hero' },
        h(
          'div',
          { class: 'gn-hero-art', 'aria-hidden': 'true' },
          dubs('happy'),
          h(
            'div',
            { class: 'gn-guests' },
            [10, 2, 16, 0, 12, 17, 20, 13, 1, 23].map((g, i) =>
              drawn('gn-avatar lg', guestSvg(g, PLAYER_COLORS[i]!)),
            ),
          ),
        ),
        this.logo(),
        h('h1', { class: 'gn-hero-title' }, 'One screen. Everyone’s phones. Seven party games.'),
        h(
          'p',
          { class: 'gn-lead' },
          'Open this on a laptop or TV to host. Friends join on their phones with the room code. No apps, no accounts.',
        ),
        h(
          'div',
          { class: 'gn-hero-actions' },
          phoneSized ? [joinBtn, phonesBtn, hostBtn] : [hostBtn, joinBtn, phonesBtn],
        ),
      ),
      h(
        'section',
        { class: 'gn-cards' },
        GAME_IDS.map((id) => this.card(id)),
      ),
      h(
        'p',
        { class: 'gn-foot' },
        'Just two of you and no TV? ',
        h('a', { href: '?mode=classic', 'data-testid': 'classic' }, 'Play classic Reverse (Esrever)'),
        ' · ',
        h('a', { href: '#credits', onclick: (e: Event) => (e.preventDefault(), this.credits()) }, 'Credits'),
      ),
    );
  }

  private credits(): void {
    alert(
      'Game Night content credits\n\n' +
        '• Original prompts written for Game Night\n' +
        '• Quick, Draw! subjects © Google, CC BY 4.0\n' +
        '• Open Trivia Database (opentdb.com), CC BY-SA 4.0\n' +
        '• Cards Against Humanity (official black cards), CC BY-NC-SA 4.0\n' +
        '• Rumpus (rodwilco/rumpus), AGPL-3.0\n' +
        '• Quiplibre (hyperdriveguy/quiplibre), AGPL-3.0\n' +
        '• Digual Games fallback prompts (argosautomation/digual-games), MIT per README\n' +
        '• Pictionary idioms (nick-aschenbach/game-words), MIT\n\n' +
        'Music (trimmed and looped): "Monkeys Spinning Monkeys", "Onion Capers", "Mischief Maker", "Deadly Roulette", "Spy Groove", "Cheery Monday", "Vivacity", "Secrets of the Schoolyard", "Scheming Weasel (slower version)", "Funkorama", "Your Call", "Pixel Peeker Polka - slower", "DarxieLand", "Android Sock Hop", "Blobby Samba", "Disco con Tutti", "Professor Umlaut", "Der Kleber Sting", "Heroic Reception" by Kevin MacLeod (incompetech.com), licensed under Creative Commons: By Attribution 4.0 (creativecommons.org/licenses/by/4.0). Gong (DiArchangeli) and drum roll (HoBoTrails) from freesound.org, CC0.\n\n' +
        'Full list with links: CREDITS.md in the source repository.',
    );
  }

  private card(id: GameId, options: { selected?: boolean; onClick?: () => void } = {}): HTMLElement {
    const g = GAMES[id];
    return h(
      'article',
      {
        class: `gn-card game-${id}${options.selected ? ' selected' : ''}${options.onClick ? ' clickable' : ''}`,
        'data-testid': `card-${id}`,
        onclick: options.onClick,
        role: options.onClick ? 'button' : undefined,
        tabIndex: options.onClick ? 0 : undefined,
      },
      h('div', { class: 'gn-card-art', 'aria-hidden': 'true' }, drawn('gn-art', gameIconSvg(id))),
      h(
        'div',
        { class: 'gn-card-body' },
        h('h3', {}, g.title),
        h('p', { class: 'gn-card-tag' }, g.tagline),
        h('p', { class: 'gn-card-blurb' }, g.blurb),
        h('p', { class: 'gn-card-meta' }, h('span', {}, g.players), h('span', {}, g.minutes)),
        options.onClick
          ? h('span', { class: 'gn-card-cta' }, options.selected ? 'Selected ✓' : 'Select')
          : null,
      ),
    );
  }

  /**
   * Who to be: the character, their colour, and what's behind them. `taken` ones belong to
   * others in the room. `onPick` gets just what changed.
   */
  private lookPicker(
    look: Look,
    others: PublicPlayer[],
    onPick: (change: Partial<Look>) => void,
  ): HTMLElement {
    const color = PLAYER_COLORS[look.color]!;
    const chars = new Set(others.map(charOf));
    const colors = new Set(others.map((p) => p.color));
    const swatch = (kind: 'color' | 'bg', i: number, fill: string, taken: boolean) =>
      h('button', {
        class: `gn-swatch${look[kind] === i ? ' on' : ''}`,
        type: 'button',
        style: `--sw:${fill}`,
        disabled: taken,
        'aria-label': `${kind === 'bg' ? 'Background' : 'Colour'} ${i + 1}${taken ? ' (taken)' : ''}`,
        'aria-pressed': String(look[kind] === i),
        'data-testid': `${kind}-${i}`,
        onclick: () => onPick({ [kind]: i }),
      });
    return h(
      'div',
      { class: 'gn-look', style: `--pc:${color}`, 'data-testid': 'look' },
      h(
        'div',
        { class: 'gn-look-chars' },
        Array.from({ length: CHAR_COUNT }, (_, i) => {
          const taken = chars.has(i);
          const button = drawn('', guestSvg(i, color));
          return h(
            'button',
            {
              class: `gn-look-char${look.char === i ? ' on' : ''}`,
              type: 'button',
              disabled: taken,
              'aria-label': `Character ${i + 1}${taken ? ' (taken)' : ''}`,
              'aria-pressed': String(look.char === i),
              'data-testid': `char-${i}`,
              onclick: () => onPick({ char: i }),
            },
            button,
          );
        }),
      ),
      h('span', { class: 'gn-look-label' }, 'Colour'),
      h(
        'div',
        { class: 'gn-look-row' },
        PLAYER_COLORS.map((c, i) => swatch('color', i, c, colors.has(i))),
      ),
      h('span', { class: 'gn-look-label' }, 'Background'),
      h(
        'div',
        { class: 'gn-look-row' },
        BACKGROUNDS.slice(0, BG_COUNT).map((c, i) =>
          swatch('bg', i, c ?? `color-mix(in srgb, ${color} 28%, #fff)`, false),
        ),
      ),
    );
  }

  /** The picker on the join forms, before there's a room to ask. */
  private formLook(): HTMLElement {
    const el = h('div', { class: 'gn-form-look' });
    const draw = () => {
      const look = savedLook();
      saveLook(look); // a random start is kept, so it's what they join as
      el.replaceChildren(
        avatar({ id: '', name: '', online: true, ...look }, 'md'),
        this.lookPicker(look, [], (change) => {
          saveLook(change);
          draw();
        }),
      );
    };
    draw();
    return el;
  }

  /** Phones only: the host's name, then this phone makes the room. */
  private phonesForm(): HTMLElement {
    const nameInput = h('input', {
      class: 'gn-input',
      value: store.get('gn:name') ?? '',
      placeholder: 'Your name',
      maxLength: 14,
      autocomplete: 'nickname',
      enterKeyHint: 'go',
      'data-testid': 'host-name',
    });
    const submit = () => {
      const n = nameInput.value.trim();
      if (!n) return toast('Enter your name.');
      void this.hostPhones(n);
    };
    nameInput.addEventListener('keydown', (e) => e.key === 'Enter' && submit());
    return h(
      'div',
      { class: 'gn-join' },
      this.logo(true),
      h('h1', {}, 'Phones only'),
      h(
        'p',
        { class: 'gn-hint' },
        'No TV needed: your phone runs the game and you play on it too. Everyone sees the game on their own phone. Keep this screen open while you play.',
      ),
      h('label', { class: 'gn-field' }, h('span', {}, 'Your name'), nameInput),
      this.formLook(),
      h(
        'button',
        { class: 'gn-btn primary big', type: 'button', onclick: submit, 'data-testid': 'create-phones' },
        'Create room',
      ),
      h('button', { class: 'gn-link', type: 'button', onclick: () => this.go({ name: 'home' }) }, '‹ Back'),
    );
  }

  private joinForm(code: string): HTMLElement {
    const codeInput = h('input', {
      class: 'gn-input code',
      value: code,
      placeholder: 'ABCD',
      maxLength: 4,
      autocapitalize: 'characters',
      autocomplete: 'off',
      inputMode: 'text',
      'data-testid': 'join-code',
    });
    codeInput.addEventListener('input', () => (codeInput.value = cleanGnCode(codeInput.value)));
    const nameInput = h('input', {
      class: 'gn-input',
      value: store.get('gn:name') ?? '',
      placeholder: 'Your name',
      maxLength: 14,
      autocomplete: 'nickname',
      enterKeyHint: 'go',
      'data-testid': 'join-name',
    });
    const submit = () => {
      const c = cleanGnCode(codeInput.value);
      const n = nameInput.value.trim();
      if (c.length !== 4) return toast('Enter the 4-character room code from the TV.');
      if (!n) return toast('Enter your name.');
      void this.joinRoom(c, n);
    };
    nameInput.addEventListener('keydown', (e) => e.key === 'Enter' && submit());
    return h(
      'div',
      { class: 'gn-join' },
      this.logo(true),
      h('h1', {}, 'Join the game'),
      h('label', { class: 'gn-field' }, h('span', {}, 'Room code'), codeInput),
      h('label', { class: 'gn-field' }, h('span', {}, 'Name'), nameInput),
      this.formLook(),
      h(
        'button',
        { class: 'gn-btn primary big', type: 'button', onclick: submit, 'data-testid': 'join' },
        'Join',
      ),
      h('button', { class: 'gn-link', type: 'button', onclick: () => this.go({ name: 'home' }) }, '‹ Back'),
    );
  }

  // ---- TV ------------------------------------------------------------------------------

  private joinUrl(code: string): string {
    const url = new URL(location.origin + location.pathname);
    url.searchParams.set('join', code);
    if (new URLSearchParams(location.search).get('net') === 'local') url.searchParams.set('net', 'local');
    return url.toString();
  }

  /** The browser is holding the sound until someone taps: say so, big. */
  private soundPrompt(): HTMLElement | null {
    if (!this.host || !music.blocked || isMuted()) return null;
    return h(
      'button',
      {
        class: 'gn-btn big gn-sound-prompt',
        type: 'button',
        'data-testid': 'start-music',
        onclick: () => music.resume(true),
      },
      'Turn the sound on',
    );
  }

  private tvBar(room: PublicRoom): HTMLElement {
    const host = this.host!;
    const game = room.game;
    const muteBtn = h(
      'button',
      {
        class: 'gn-icon-btn',
        type: 'button',
        title: isMuted() ? 'Sound off' : 'Sound on',
        'aria-label': 'Toggle sound',
        onclick: () => (setMuted(!isMuted()), this.render(true)),
      },
      isMuted() ? '🔇' : '🔊',
    );
    const volume = h('input', {
      type: 'range',
      min: 0,
      max: 100,
      value: String(Math.round(music.volume * 100)),
      class: 'gn-volume',
      title: 'Music volume',
      'aria-label': 'Music volume',
      'data-testid': 'music-volume',
    });
    volume.addEventListener('input', () => music.setVolume(Number(volume.value) / 100));
    const sound = h('div', { class: 'gn-sound' }, volume, muteBtn);
    const controls = room.tutorial
      ? [
          h(
            'button',
            {
              class: 'gn-btn small',
              type: 'button',
              'data-testid': 'end-game',
              onclick: () => host.dispatch({ type: 'lobby' }),
            },
            '‹ Back',
          ),
        ]
      : game
        ? game.over
          ? []
          : [
              h(
                'button',
                {
                  class: 'gn-btn small',
                  type: 'button',
                  'data-testid': game.paused ? 'resume' : 'pause',
                  onclick: () => host.dispatch({ type: game.paused ? 'resume' : 'pause' }),
                },
                game.paused ? '▶ Resume' : '❚❚ Pause',
              ),
              h(
                'button',
                {
                  class: 'gn-btn small',
                  type: 'button',
                  'data-testid': 'skip',
                  onclick: () => host.dispatch({ type: 'skip' }),
                },
                'Skip ⏭',
              ),
              h(
                'button',
                {
                  class: 'gn-btn small',
                  type: 'button',
                  'data-testid': 'end-game',
                  onclick: () =>
                    confirm('End this game and go back to the lobby?') && host.dispatch({ type: 'lobby' }),
                },
                'End game',
              ),
            ]
        : [
            h(
              'button',
              {
                class: 'gn-btn small',
                type: 'button',
                'data-testid': 'packs',
                onclick: () => ((this.packsOpen = !this.packsOpen), this.render(true)),
              },
              'Content packs',
            ),
            h(
              'button',
              { class: 'gn-btn small', type: 'button', onclick: () => this.closeRoom() },
              'Close room',
            ),
          ];
    return h(
      'header',
      { class: 'gn-bar' },
      this.logo(true),
      game ? h('span', { class: `gn-bar-game game-${game.id}` }, GAMES[game.id].title) : null,
      h(
        'span',
        { class: 'gn-bar-code' },
        'Join at ',
        h('b', {}, location.host),
        ' · code ',
        h('b', { 'data-testid': 'bar-code' }, room.code),
      ),
      h('div', { class: 'gn-bar-actions' }, controls, sound),
    );
  }

  private tv(): HTMLElement {
    const host = this.host!;
    const room = host.publicRoom();
    const game = room.game;
    let body: HTMLElement;
    if (room.tutorial) body = this.tutorial(room);
    else if (!game) body = this.lobby(room);
    else if (game.over) body = this.results(room);
    else {
      body = h(
        'div',
        { class: `gn-game game-${game.id}` },
        UIS[game.id].tv({ room, view: game.view, players: playerMap(room), paused: game.paused }),
        game.paused
          ? h('div', { class: 'gn-paused', 'data-testid': 'paused' }, dubs('idle'), h('h1', {}, 'Paused'))
          : null,
      );
    }
    return h(
      'div',
      { class: 'gn-tv-frame' },
      this.tvBar(room),
      h('div', { class: 'gn-fit' }, body),
      this.soundPrompt(),
      this.packsOpen && !game ? this.packsPanel() : null,
    );
  }

  /** How to play, for everyone at once: on the TV, or on a phone when there isn't one. */
  private tutorial(room: PublicRoom): HTMLElement {
    const t = room.tutorial!;
    const waiting = room.players.filter((p) => !p.bot && !t.ready.includes(p.id));
    return h(
      'section',
      { class: `gn-stage tutorial game-${t.game}` },
      h(
        'header',
        { class: 'gn-tv-head' },
        h(
          'div',
          {},
          h('p', { class: 'gn-kicker' }, 'How to play'),
          h('h1', { class: 'gn-tv-title' }, GAMES[t.game].title),
        ),
        timer(t.deadline, false, true),
      ),
      tutorialSteps(t.game),
      h(
        'div',
        { class: 'gn-tut-foot' },
        waitingRow(
          room,
          waiting.map((p) => p.id),
          'Tap “Got it” on your phone:',
        ),
        h(
          'button',
          {
            class: 'gn-btn primary big',
            type: 'button',
            'data-testid': 'tutorial-skip',
            onclick: () => this.controls()?.send({ type: 'skip', deadline: t.deadline }),
          },
          'Start now',
        ),
      ),
    );
  }

  /** The same steps on a phone, with a button to say you've read them. */
  private phoneTutorial(room: PublicRoom, me: string): HTMLElement {
    const t = room.tutorial!;
    const ready = t.ready.includes(me);
    const controls = this.controls();
    const left = room.players.filter((p) => !p.bot && !t.ready.includes(p.id)).length;
    return h(
      'div',
      { class: `gn-phone-stack game-${t.game}`, 'data-testid': 'phone-tutorial' },
      h(
        'div',
        { class: 'gn-phone-head' },
        h('h2', {}, `How to play ${GAMES[t.game].title}`),
        timer(t.deadline),
      ),
      tutorialSteps(t.game),
      h(
        'button',
        {
          class: 'gn-btn primary big',
          type: 'button',
          disabled: ready,
          'data-testid': 'got-it',
          onclick: () => this.client!.dispatch({ type: 'ready' }),
        },
        ready ? `Waiting for ${left} more…` : 'Got it!',
      ),
      controls
        ? h(
            'button',
            {
              class: 'gn-link',
              type: 'button',
              'data-testid': 'tutorial-skip',
              onclick: () => controls.send({ type: 'skip', deadline: t.deadline }),
            },
            'Start now without waiting',
          )
        : null,
    );
  }

  /** What this page may run the room with, or null when it's just a player. */
  private controls(): Controls | null {
    const host = this.host;
    if (host)
      return {
        ...host.controlView(),
        send: (action) => (action.type === 'addBot' ? host.addBot() : host.dispatch(action)),
      };
    const client = this.client;
    const control = client?.slot?.control;
    return client && control
      ? { ...control, send: (action) => client.dispatch({ type: 'control', action }) }
      : null;
  }

  private lobby(room: PublicRoom): HTMLElement {
    const host = this.host!;
    const url = this.joinUrl(room.code);
    const selected = room.selected;
    const module = modules[selected];
    const enough = room.players.length >= module.minPlayers;
    const settingRows = this.settingsRows(room, this.controls()!);
    const boss = room.players.find((p) => p.id === room.controller);
    const wins = room.wins;
    return h(
      'div',
      { class: 'gn-lobby' },
      h(
        'aside',
        { class: 'gn-join-panel' },
        h(
          'div',
          { class: 'gn-join-how' },
          h('div', { class: 'gn-qr' }, qrSvg(url, `QR code to join room ${room.code}`)),
          h(
            'div',
            {},
            h('p', { class: 'gn-kicker' }, 'Scan to join, or go to'),
            h('p', { class: 'gn-join-url' }, location.host),
            h('p', { class: 'gn-kicker' }, 'Room code'),
            h('div', { class: 'gn-code', 'data-testid': 'room-code' }, room.code),
          ),
        ),
        h(
          'ul',
          { class: 'gn-players', 'data-testid': 'players' },
          room.players.length
            ? room.players.map((p) =>
                h(
                  'li',
                  { class: `gn-player${p.online ? '' : ' away'}`, style: `--pc:${colorOf(p)}` },
                  avatar(p),
                  h('span', { class: 'gn-player-name' }, p.name),
                  p.bot
                    ? h('span', { class: 'gn-bot', title: 'Bot: played by this screen' }, '🤖 bot')
                    : null,
                  wins[p.id]
                    ? h('span', { class: 'gn-trophy', title: 'Games won tonight' }, `🏆 ${wins[p.id]}`)
                    : null,
                  p.bot
                    ? null
                    : h(
                        'button',
                        {
                          class: `gn-remote${p.id === room.controller ? ' on' : ''}`,
                          type: 'button',
                          title:
                            p.id === room.controller
                              ? `${p.name} runs the room. Tap to take it back`
                              : `Let ${p.name} run the room from their phone`,
                          'aria-label': `${p.name} runs the room`,
                          'aria-pressed': String(p.id === room.controller),
                          'data-testid': `remote-${p.name}`,
                          onclick: () =>
                            host.dispatch({
                              type: 'controller',
                              id: p.id === room.controller ? null : p.id,
                            }),
                        },
                        '🎮',
                      ),
                  h(
                    'button',
                    {
                      class: 'gn-kick',
                      type: 'button',
                      title: `Remove ${p.name}`,
                      'aria-label': `Remove ${p.name}`,
                      onclick: () =>
                        (p.bot || confirm(`Remove ${p.name} from the room?`)) &&
                        host.dispatch({ type: 'kick', id: p.id }),
                    },
                    '✕',
                  ),
                ),
              )
            : h('li', { class: 'gn-empty' }, 'Waiting for players…'),
        ),
        h(
          'button',
          {
            class: 'gn-btn small',
            type: 'button',
            disabled: room.players.length >= MAX_PLAYERS,
            title: 'A player this screen plays itself, for testing or a small group',
            'data-testid': 'add-bot',
            onclick: () => host.addBot(),
          },
          'Add a bot',
        ),
        room.players.some((p) => !p.bot)
          ? h(
              'p',
              { class: 'gn-hint gn-remote-hint', 'data-testid': 'remote-hint' },
              boss
                ? h('span', {}, '🎮 ', nameTag(boss), ' is running the room from their phone.')
                : 'Tap 🎮 to let that player pick and start games from their phone.',
            )
          : null,
      ),
      h(
        'section',
        { class: 'gn-pick' },
        h(
          'div',
          { class: 'gn-pick-head' },
          dubs(enough ? 'happy' : 'thinking'),
          h('h1', { class: 'gn-section-title' }, 'Pick a game'),
        ),
        h(
          'div',
          { class: 'gn-cards compact' },
          GAME_IDS.map((id) =>
            this.card(id, {
              selected: id === selected,
              onClick: () => host.dispatch({ type: 'select', game: id }),
            }),
          ),
        ),
        h(
          'div',
          { class: `gn-launch game-${selected}` },
          h('div', { class: 'gn-settings' }, settingRows),
          h(
            'button',
            {
              class: 'gn-btn primary big',
              type: 'button',
              disabled: !enough,
              'data-testid': 'start-game',
              onclick: () => {
                unlockSound();
                host.dispatch({ type: 'start' });
              },
            },
            enough ? `Start ${GAMES[selected].title}` : `Need ${module.minPlayers} players`,
          ),
        ),
      ),
    );
  }

  /** The selected game's settings, as selects that change them. */
  private settingsRows(room: PublicRoom, { settings, categories, send }: Controls): HTMLElement[] {
    const selected = room.selected;
    return modules[selected].settings.map((def) => {
      const options =
        def.key === 'category' && categories.length
          ? [
              { value: 'any', label: 'Everything' },
              ...categories.map((c) => ({
                value: c,
                label: c[0]!.toUpperCase() + c.slice(1),
              })),
            ]
          : def.options;
      const select = h(
        'select',
        { class: 'gn-select', 'data-testid': `setting-${def.key}` },
        options.map((o) =>
          h(
            'option',
            { value: String(o.value), selected: String(settings[def.key]) === String(o.value) },
            o.label,
          ),
        ),
      );
      select.addEventListener('change', () => {
        const option = options.find((o) => String(o.value) === select.value);
        if (option) send({ type: 'setting', game: selected, key: def.key, value: option.value });
      });
      return h('label', { class: 'gn-setting' }, h('span', {}, def.label), select);
    });
  }

  private results(room: PublicRoom): HTMLElement {
    const controls = this.controls();
    const result = room.result;
    const players = playerMap(room);
    if (!result) return h('div', {});
    const winners = result.winners.map((id) => players.get(id)).filter(Boolean);
    const scored = GAMES[result.game].scored !== false;
    const title = !scored
      ? 'That’s a wrap!'
      : winners.length === 0
        ? 'Nobody scored!'
        : winners.length === 1
          ? `${winners[0]!.name} wins!`
          : `It’s a tie!`;
    return h(
      'section',
      { class: `gn-results game-${result.game}` },
      h(
        'div',
        { class: 'gn-confetti', 'aria-hidden': 'true' },
        Array.from({ length: 24 }, (_, i) => h('i', { style: `--i:${i}` })),
      ),
      h('div', { class: 'gn-winners' }, dubs('happy'), scored ? winners.map((w) => avatar(w, 'lg')) : null),
      h('p', { class: 'gn-kicker' }, `${GAMES[result.game].title}${scored ? ' · final results' : ''}`),
      h('h1', { class: 'gn-huge', 'data-testid': 'winner' }, title),
      winners.length > 1 ? h('p', { class: 'gn-lead' }, winners.map((w) => w!.name).join(' & ')) : null,
      !scored
        ? h('p', { class: 'gn-lead' }, 'No points in this one, just the chaos.')
        : h(
            'ol',
            { class: 'gn-podium', 'data-testid': 'standings' },
            result.standings.map((row, i) =>
              h(
                'li',
                { class: row.rank === 1 ? 'first' : '', style: `--pc:${colorOf(row)}; --i:${i}` },
                h('span', { class: 'gn-rank' }, `#${row.rank}`),
                avatar(players.get(row.id) ?? { ...row, online: true }, 'md'),
                h('span', { class: 'gn-podium-name' }, row.name),
                h('b', {}, row.score.toLocaleString()),
                room.wins[row.id] ? h('span', { class: 'gn-trophy' }, `🏆 ${room.wins[row.id]}`) : null,
              ),
            ),
          ),
      controls ? this.nextButtons(controls) : h('p', { class: 'gn-hint' }, 'The host picks what’s next.'),
    );
  }

  /** After a game: the same one again, or back to pick another. */
  private nextButtons({ send }: Controls): HTMLElement {
    return h(
      'div',
      { class: 'gn-results-actions' },
      h(
        'button',
        {
          class: 'gn-btn primary big',
          type: 'button',
          'data-testid': 'play-again',
          onclick: () => send({ type: 'restart' }),
        },
        'Play again',
      ),
      h(
        'button',
        {
          class: 'gn-btn big',
          type: 'button',
          'data-testid': 'to-lobby',
          onclick: () => send({ type: 'lobby' }),
        },
        'Back to Game Night',
      ),
    );
  }

  private packsPanel(): HTMLElement {
    const packs = customPacks(safeStorage);
    const file = h('input', {
      type: 'file',
      accept: '.json,.csv,application/json,text/csv',
      'data-testid': 'pack-file',
    });
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      if (!f) return;
      const text = await f.text();
      const id = f.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'custom';
      let pack: Pack | null = null;
      try {
        pack = f.name.endsWith('.csv') ? parseCsvPack(text, id) : parsePack(JSON.parse(text), id);
      } catch {
        pack = null;
      }
      if (!pack) return toast('That file has no prompts Game Night can use.');
      saveCustomPacks(safeStorage, [...packs.filter((p) => p.id !== pack!.id), pack]);
      await this.reloadLibrary();
      toast(`Loaded “${pack.title}”`);
    });
    return h(
      'div',
      { class: 'gn-dialog', role: 'dialog', 'aria-label': 'Content packs' },
      h('h2', {}, 'Content packs'),
      h(
        'p',
        { class: 'gn-hint' },
        `Built in: ${this.library!.quip.length} Quip prompts, ${this.library!.bluff.length} Bluff questions, ${this.library!.sketch.length} drawing prompts. Add your own (JSON or CSV with columns game,text,answer,decoys,category,maturity). Custom packs stay in this browser.`,
      ),
      h(
        'ul',
        { class: 'gn-pack-list' },
        packs.map((p) =>
          h(
            'li',
            {},
            h('b', {}, p.title),
            ` ${(p.quip?.length ?? 0) + (p.bluff?.length ?? 0) + (p.sketch?.length ?? 0)} items`,
            h(
              'button',
              {
                class: 'gn-link',
                type: 'button',
                onclick: async () => {
                  saveCustomPacks(
                    safeStorage,
                    packs.filter((x) => x.id !== p.id),
                  );
                  await this.reloadLibrary();
                },
              },
              'Remove',
            ),
          ),
        ),
      ),
      h('label', { class: 'gn-btn' }, 'Load a pack file…', file),
      h(
        'button',
        {
          class: 'gn-btn primary',
          type: 'button',
          onclick: () => ((this.packsOpen = false), this.render(true)),
        },
        'Done',
      ),
    );
  }

  private async reloadLibrary(): Promise<void> {
    const fresh = await loadLibrary(safeStorage);
    if (this.library) Object.assign(this.library, fresh);
    this.render(true);
  }

  // ---- Phone ---------------------------------------------------------------------------

  private phone(): HTMLElement {
    const c = this.client!;
    const room = c.room;
    const me = room?.players.find((p) => p.id === c.id);
    setMe(me);
    const controls = this.controls();
    const banner = c.connected()
      ? null
      : h(
          'div',
          { class: 'gn-offline', 'data-testid': 'offline' },
          room?.phonesOnly ? 'Reconnecting to the host’s phone…' : 'Reconnecting to the TV…',
        );
    let body: HTMLElement;
    if (c.status === 'kicked') {
      body = phoneNote('shocked', 'You were removed from this room', null, 'kicked');
    } else if (c.status === 'full') {
      body = phoneNote('shocked', 'This room is full', 'Ten players is the limit.');
    } else if (!room || !me) {
      body = phoneNote(
        'thinking',
        `Joining room ${c.code}…`,
        room ? 'Almost there.' : 'Looking for the TV. Is the room code right?',
        'joining',
      );
    } else if (room.tutorial) {
      body = this.phoneTutorial(room, me.id);
    } else if (!room.game) {
      body = controls ? this.phoneHostLobby(room, me.id, controls) : this.phoneLobby(room, me.id);
    } else if (room.phonesOnly && room.game.over) {
      body = this.results(room);
    } else if (room.game.over) {
      const row = room.result?.standings.find((r) => r.id === me.id);
      const won = room.result?.winners.includes(me.id);
      if (won) buzz(200);
      body = phoneNote(
        'me',
        GAMES[room.game.id].scored === false
          ? 'That’s a wrap!'
          : won
            ? 'You won!'
            : row
              ? `You came #${row.rank}`
              : 'Game over',
        GAMES[room.game.id].scored === false
          ? 'Look at the TV'
          : row
            ? `${row.score.toLocaleString()} points`
            : 'Look at the TV',
        'phone-result',
      );
      if (controls) body.append(this.nextButtons(controls));
    } else if (!room.game.players.includes(me.id)) {
      body = room.phonesOnly
        ? this.stage(room)
        : phoneNote('idle', 'Game in progress', 'You’ll be in the next one. Watch the TV!', 'spectating');
    } else {
      const ui = UIS[room.game.id];
      const controller = ui.phone({
        room,
        view: room.game.view,
        priv: c.slot?.view ?? null,
        me,
        players: playerMap(room),
        paused: room.game.paused,
        sending: c.hasPending(),
        phonesOnly: room.phonesOnly,
        send: (action) => c.dispatch({ type: 'play', action }),
      });
      body = room.phonesOnly ? this.withStage(room, controller) : controller;
    }
    return h(
      'div',
      { class: `gn-phone-frame${room?.game ? ` game-${room.game.id}` : ''}` },
      banner,
      h(
        'header',
        { class: 'gn-phone-bar' },
        me ? h('span', { class: 'gn-me' }, avatar(me, 'sm'), nameTag(me)) : this.logo(true),
        room?.game ? h('span', { class: 'gn-bar-game' }, GAMES[room.game.id].title) : null,
        h('span', {
          class: `gn-dot${c.connected() ? ' on' : ''}`,
          title: c.connected() ? 'Connected' : 'Reconnecting',
        }),
      ),
      controls && room?.game && !room.game.over ? this.hostStrip(room, controls) : null,
      h('div', { class: 'gn-phone-body' }, body),
      this.soundPrompt(),
    );
  }

  /** Phones only: what the TV would show, sized for a phone. */
  private stage(room: PublicRoom): HTMLElement {
    const game = room.game!;
    return h(
      'div',
      { class: 'gn-mini', 'data-testid': 'stage' },
      UIS[game.id].tv({ room, view: game.view, players: playerMap(room), paused: game.paused }),
    );
  }

  /**
   * Phones only: the controller when there's something to do; otherwise ("look at the TV",
   * "answer sent") a short note above the stage.
   */
  private withStage(room: PublicRoom, controller: HTMLElement): HTMLElement {
    if (controller.querySelector('[data-testid="look-up"]') || controller.dataset.testid === 'look-up')
      return this.stage(room);
    if (controller.classList.contains('gn-note')) {
      controller.classList.add('compact');
      return h('div', { class: 'gn-phone-stack' }, controller, this.stage(room));
    }
    return controller;
  }

  /** Pause / skip / end during a game, for whoever runs the room from a phone. */
  private hostStrip(room: PublicRoom, { send }: Controls): HTMLElement {
    const paused = room.game!.paused;
    const deadline = (room.game!.view as { deadline?: number | null }).deadline ?? null;
    return h(
      'div',
      { class: 'gn-host-strip' },
      // The sound is this phone's own only when it hosts.
      this.host
        ? h(
            'button',
            {
              class: 'gn-btn small',
              type: 'button',
              'data-testid': 'phone-sound',
              'aria-label': isMuted() ? 'Turn music on' : 'Turn music off',
              onclick: () => (setMuted(!isMuted()), this.render(true)),
            },
            isMuted() ? '🔇' : '🔊',
          )
        : null,
      h(
        'button',
        {
          class: 'gn-btn small',
          type: 'button',
          'data-testid': paused ? 'resume' : 'pause',
          onclick: () => send({ type: paused ? 'resume' : 'pause' }),
        },
        paused ? '▶ Resume' : '❚❚ Pause',
      ),
      h(
        'button',
        {
          class: 'gn-btn small',
          type: 'button',
          'data-testid': 'skip',
          onclick: () => send({ type: 'skip', deadline }),
        },
        'Skip ⏭',
      ),
      h(
        'button',
        {
          class: 'gn-btn small',
          type: 'button',
          'data-testid': 'end-game',
          onclick: () => confirm('End this game and go back to the lobby?') && send({ type: 'lobby' }),
        },
        'End',
      ),
    );
  }

  /** The lobby for whoever runs the room from a phone: players, bots, pick a game, start. */
  private phoneHostLobby(room: PublicRoom, me: string, controls: Controls): HTMLElement {
    const { send } = controls;
    const url = this.joinUrl(room.code);
    const module = modules[room.selected];
    const enough = room.players.length >= module.minPlayers;
    const share = async () => {
      if (navigator.share) {
        await navigator
          .share({ title: 'Game Night', text: `Join my Game Night! Room ${room.code}`, url })
          .catch(() => undefined);
      } else {
        await navigator.clipboard?.writeText(url).then(
          () => toast('Link copied'),
          () => toast(url),
        );
      }
    };
    return h(
      'div',
      { class: 'gn-phone-stack', 'data-testid': 'host-lobby' },
      room.phonesOnly
        ? null
        : h('p', { class: 'gn-alert', 'data-testid': 'in-charge' }, '🎮 You’re running the room from here.'),
      h(
        'section',
        { class: 'gn-invite' },
        h('div', { class: 'gn-qr small' }, qrSvg(url, `QR code to join room ${room.code}`)),
        h(
          'div',
          {},
          h('p', { class: 'gn-kicker' }, 'Room code'),
          h('div', { class: 'gn-code small', 'data-testid': 'room-code' }, room.code),
          h('button', { class: 'gn-btn small', type: 'button', onclick: () => void share() }, 'Share link'),
        ),
      ),
      h(
        'ul',
        { class: 'gn-players', 'data-testid': 'players' },
        room.players.map((p) =>
          h(
            'li',
            { class: `gn-player${p.online ? '' : ' away'}`, style: `--pc:${colorOf(p)}` },
            avatar(p, 'sm'),
            h('span', { class: 'gn-player-name' }, p.name, p.id === me ? ' (you)' : ''),
            p.bot ? h('span', { class: 'gn-bot' }, '🤖 bot') : null,
            room.wins[p.id] ? h('span', { class: 'gn-trophy' }, `🏆 ${room.wins[p.id]}`) : null,
            p.id === me
              ? null
              : h(
                  'button',
                  {
                    class: 'gn-kick visible',
                    type: 'button',
                    'aria-label': `Remove ${p.name}`,
                    onclick: () =>
                      (p.bot || confirm(`Remove ${p.name} from the room?`)) &&
                      send({ type: 'kick', id: p.id }),
                  },
                  '✕',
                ),
          ),
        ),
      ),
      h(
        'button',
        {
          class: 'gn-btn small',
          type: 'button',
          disabled: room.players.length >= MAX_PLAYERS,
          'data-testid': 'add-bot',
          onclick: () => send({ type: 'addBot' }),
        },
        'Add a bot',
      ),
      this.myself(room, me),
      h('h2', {}, 'Pick a game'),
      h(
        'div',
        { class: 'gn-game-list' },
        GAME_IDS.map((id) =>
          h(
            'button',
            {
              class: `gn-game-pick game-${id}${id === room.selected ? ' selected' : ''}`,
              type: 'button',
              'data-testid': `card-${id}`,
              onclick: () => send({ type: 'select', game: id }),
            },
            drawn('gn-art', gameIconSvg(id)),
            h('b', {}, GAMES[id].title),
            h('small', {}, GAMES[id].tagline),
          ),
        ),
      ),
      h('div', { class: `gn-settings phone game-${room.selected}` }, this.settingsRows(room, controls)),
      h(
        'button',
        {
          class: `gn-btn primary big game-${room.selected}`,
          type: 'button',
          disabled: !enough,
          'data-testid': 'start-game',
          onclick: () => send({ type: 'start' }),
        },
        enough ? `Start ${GAMES[room.selected].title}` : `Need ${module.minPlayers} players (add bots?)`,
      ),
      this.host
        ? h('button', { class: 'gn-link', type: 'button', onclick: () => this.closeRoom() }, 'Close room')
        : this.leaveLink(),
    );
  }

  /** This player's name and character, to change any time before a game. */
  private myself(room: PublicRoom, me: string): HTMLElement {
    const c = this.client!;
    const player = room.players.find((p) => p.id === me)!;
    const key = 'rename';
    if (!drafts.has(key)) drafts.set(key, player.name);
    const input = draftInput(key, { maxLength: 14, class: 'gn-input', 'data-testid': 'rename-input' });
    const save = h('button', { class: 'gn-btn small', type: 'button' }, 'Rename');
    save.addEventListener('click', () => {
      const name = input.value.trim();
      if (name && name !== player.name) {
        c.dispatch({ type: 'rename', name });
        store.set('gn:name', name);
        tabStorage.setItem('gn:name', name);
      }
    });
    const look: Look = { char: charOf(player), color: player.color, bg: player.bg ?? 0 };
    return h(
      'details',
      {
        class: 'gn-myself',
        open: this.lookOpen,
        'data-testid': 'myself',
        ontoggle: (e: Event) => (this.lookOpen = (e.target as HTMLDetailsElement).open),
      },
      h('summary', { 'data-testid': 'change-look' }, 'Change your name or character'),
      h('div', { class: 'gn-answer-row' }, input, save),
      this.lookPicker(
        look,
        room.players.filter((p) => p.id !== me),
        (change) => {
          saveLook(change);
          c.dispatch({ type: 'look', look: change });
        },
      ),
    );
  }

  private leaveLink(): HTMLElement {
    return h(
      'button',
      { class: 'gn-link', type: 'button', onclick: () => confirm('Leave this room?') && this.leaveRoom() },
      'Leave room',
    );
  }

  private phoneLobby(room: PublicRoom, me: string): HTMLElement {
    const player = room.players.find((p) => p.id === me)!;
    const boss = room.players.find((p) => p.id === room.controller);
    return h(
      'div',
      { class: 'gn-phone-stack center', 'data-testid': 'phone-lobby' },
      h('div', { class: 'gn-me-big', style: `--pc:${colorOf(player)}` }, avatar(player, 'lg')),
      h('h2', {}, `You’re in, ${player.name}!`),
      h(
        'p',
        { class: 'gn-hint' },
        `${room.players.length} player${room.players.length === 1 ? '' : 's'} here. ${boss ? boss.name : 'The host'} is picking a game${room.phonesOnly ? ' on their phone' : ''}: `,
        h('b', {}, GAMES[room.selected].title),
        '.',
      ),
      this.myself(room, me),
      this.leaveLink(),
    );
  }
}

/** Keeps the host phone's screen on (a locked phone pauses the room for everyone). */
function keepAwake(): void {
  const nav = navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<unknown> } };
  if (!nav.wakeLock) return;
  const request = () => void nav.wakeLock!.request('screen').catch(() => undefined);
  request();
  // The lock drops when the page is hidden; take it again on return.
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && request());
}
