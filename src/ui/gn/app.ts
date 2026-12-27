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
import { categories } from '../../content/deal';
import { GAME_IDS, modules } from '../../games/registry';
import { onlineAvailable, openChannel } from '../../net/channel';
import type { GnMessage, PublicRoom } from '../../net/gnProtocol';
import { bridge } from '../../net/bridge';
import { HostRoom } from '../../net/host';
import { PlayerClient } from '../../net/player';
import type { GameId } from '../../platform/module';
import { MAX_PLAYERS, settingsFor } from '../../platform/room';
import { h, toast } from '../dom';
import { refreshClipButtons, setClipOwner } from '../widgets';
import {
  avatar,
  clearAutoSubmits,
  colorOf,
  draftInput,
  drafts,
  GAMES,
  nameTag,
  playerMap,
  startTicker,
  swap,
} from './core';
import { bluffUi } from './games/bluff';
import { phoneNote } from './games/common';
import { quipUi } from './games/quip';
import { reverseUi } from './games/reverse';
import { sketchUi } from './games/sketch';
import { oddOneUi } from './games/oddone';
import { hotTakesUi } from './games/hottakes';
import { doodleUi } from './games/doodle';
import type { GameUi } from './games/types';
import { qrSvg } from './qr';
import { music, sceneFor } from './music';
import { buzz, isMuted, play, setMuted, unlockSound } from './sound';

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
  private lastPlayers = 0;
  private lastPhase = '';
  /** The current phase's deadline, when players are racing it. */
  private lastTimed: number | null = null;
  private packsOpen = false;

  constructor(root: HTMLElement) {
    document.body.classList.add('gn');
    this.root = h('main', { class: 'gn-root' });
    root.append(this.root);
    onClip(() => refreshClipButtons());
    music.onChange(() => this.render(true));
    document.addEventListener('pointerdown', () => {
      unlockSound();
      music.resume();
      void unlock().catch(() => undefined);
    });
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
        onGameOver: (used) => rememberUsed(safeStorage, this.library!, used),
      });
    } catch {
      toast('Couldn’t create the room. Check your connection and try again.');
      return this.go({ name: 'home' });
    }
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
        onGameOver: (used) => rememberUsed(safeStorage, this.library!, used),
      });
      this.client = await PlayerClient.open({ code, name, channel: link.player, storage: tabStorage });
    } catch {
      toast('Couldn’t create the room. Check your connection and try again.');
      return this.go({ name: 'home' });
    }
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
      this.client = await PlayerClient.open({ code, name, channel, storage: tabStorage });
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
        c.hasPending(),
        // Phones only: the stage shows others' progress, and the host phone has the controls.
        room?.phonesOnly ? room : null,
        this.host ? [this.host.room.settings, this.host.room.selected] : null,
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
    const scene = this.scene();
    const mode = this.view.name === 'tv' ? 'tv' : 'phone';
    // A new screen animates in; a re-render of the same one stays still.
    this.root.className = `gn-root gn-${mode}${scene === this.lastScene ? ' still' : ''}`;
    if (scene !== this.lastScene) stopPlayback();
    this.lastScene = scene;
    clearAutoSubmits(); // the new screen registers its own
    swap(this.root, this.screen());
  }

  /** What counts as a new screen (it animates in); re-renders of the same one stay put. */
  private scene(): string {
    const room = this.host?.publicRoom() ?? this.client?.room;
    const view = room?.game?.view as
      { phase?: string; round?: number; index?: number; current?: number; matchupIndex?: number } | undefined;
    return JSON.stringify([
      this.view.name,
      room?.game?.id,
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
      ? `${room.game.id}:${room.game.over}:${(room.game.view as { phase?: string }).phase}`
      : '';
    const view = room.game?.view as { deadline?: number | null } | undefined;
    if (phase && phase !== this.lastPhase) {
      // The clock ran out (nobody skipped, not everyone was done): a hit, then the reveal.
      const timeUp = this.lastTimed && Date.now() >= this.lastTimed;
      if (timeUp) music.sting('timeup');
      const after = timeUp ? 0.9 : 0;
      const p = (room.game!.view as { phase?: string }).phase ?? '';
      if (room.game!.over) music.sting('winner', after);
      else if (!this.lastPhase.startsWith(room.game!.id)) play('start');
      else if (/result|reveal/.test(p)) music.sting('reveal', after);
      else if ((room.game!.id === 'oddone' && p === 'guess') || p === 'show') music.sting('drumroll', after);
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
      '📺 Host on this screen',
    );
    const joinBtn = h(
      'button',
      {
        class: `gn-btn ${phoneSized ? 'primary' : ''} big`,
        type: 'button',
        'data-testid': 'join-start',
        onclick: () => this.go({ name: 'join', code: '' }),
      },
      '📱 Join on my phone',
    );
    const phonesBtn = h(
      'button',
      {
        class: 'gn-btn big',
        type: 'button',
        'data-testid': 'phones-only',
        onclick: () => this.go({ name: 'join', code: '', phonesOnly: true }),
      },
      '🤳 Phones only (no TV)',
    );
    return h(
      'div',
      { class: 'gn-home' },
      h(
        'section',
        { class: 'gn-hero' },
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
      h('div', { class: 'gn-card-art', 'aria-hidden': 'true' }, art(id)),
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
    const sound = h(
      'div',
      { class: 'gn-sound' },
      music.blocked && !isMuted()
        ? h(
            'button',
            {
              class: 'gn-btn small',
              type: 'button',
              'data-testid': 'start-music',
              onclick: () => music.resume(),
            },
            '🎵 Start music',
          )
        : null,
      h('span', { 'aria-hidden': 'true' }, '🎵'),
      volume,
      muteBtn,
    );
    const controls = game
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
    if (!game) body = this.lobby(room);
    else if (game.over) body = this.results(room);
    else {
      body = h(
        'div',
        { class: `gn-game game-${game.id}` },
        UIS[game.id].tv({ room, view: game.view, players: playerMap(room), paused: game.paused }),
        game.paused ? h('div', { class: 'gn-paused', 'data-testid': 'paused' }, h('h1', {}, 'Paused')) : null,
      );
    }
    return h(
      'div',
      { class: 'gn-tv-frame' },
      this.tvBar(room),
      body,
      this.packsOpen && !game ? this.packsPanel() : null,
    );
  }

  private lobby(room: PublicRoom): HTMLElement {
    const host = this.host!;
    const url = this.joinUrl(room.code);
    const selected = room.selected;
    const module = modules[selected];
    const enough = room.players.length >= module.minPlayers;
    const settingRows = this.settingsRows(room);
    const wins = room.wins;
    return h(
      'div',
      { class: 'gn-lobby' },
      h(
        'aside',
        { class: 'gn-join-panel' },
        h('p', { class: 'gn-kicker' }, 'Join on your phone'),
        h('div', { class: 'gn-qr' }, qrSvg(url, `QR code to join room ${room.code}`)),
        h('p', { class: 'gn-join-url' }, location.host),
        h('p', { class: 'gn-kicker' }, 'Room code'),
        h('div', { class: 'gn-code', 'data-testid': 'room-code' }, room.code),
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
          '🤖 Add a bot',
        ),
      ),
      h(
        'section',
        { class: 'gn-pick' },
        h('h1', { class: 'gn-section-title' }, 'Pick a game'),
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

  /** The selected game's settings, as selects that change them (host only). */
  private settingsRows(room: PublicRoom): HTMLElement[] {
    const host = this.host!;
    const selected = room.selected;
    const module = modules[selected];
    const settings = settingsFor(host.room, module);
    const library = this.library!;
    const kinds: Partial<Record<GameId, 'quip' | 'bluff' | 'sketch'>> = {
      quip: 'quip',
      bluff: 'bluff',
      sketch: 'sketch',
    };
    const kind = kinds[selected];
    return module.settings.map((def) => {
      const options =
        def.key === 'category' && kind
          ? [
              { value: 'any', label: 'Everything' },
              ...categories(library, kind).map((c) => ({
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
        if (option) host.dispatch({ type: 'setting', game: selected, key: def.key, value: option.value });
      });
      return h('label', { class: 'gn-setting' }, h('span', {}, def.label), select);
    });
  }

  private results(room: PublicRoom, controls = true): HTMLElement {
    const host = this.host;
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
      host && controls
        ? h(
            'div',
            { class: 'gn-results-actions' },
            h(
              'button',
              {
                class: 'gn-btn primary big',
                type: 'button',
                'data-testid': 'play-again',
                onclick: () => host.dispatch({ type: 'restart' }),
              },
              'Play again',
            ),
            h(
              'button',
              {
                class: 'gn-btn big',
                type: 'button',
                'data-testid': 'to-lobby',
                onclick: () => host.dispatch({ type: 'lobby' }),
              },
              'Back to Game Night',
            ),
          )
        : h('p', { class: 'gn-hint' }, 'The host picks what’s next.'),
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
    const banner = c.connected()
      ? null
      : h(
          'div',
          { class: 'gn-offline', 'data-testid': 'offline' },
          room?.phonesOnly ? 'Reconnecting to the host’s phone…' : 'Reconnecting to the TV…',
        );
    let body: HTMLElement;
    if (c.status === 'kicked') {
      body = phoneNote('🚪', 'You were removed from this room', null, 'kicked');
    } else if (c.status === 'full') {
      body = phoneNote('🙈', 'This room is full', 'Ten players is the limit.');
    } else if (!room || !me) {
      body = phoneNote(
        '📡',
        `Joining room ${c.code}…`,
        room ? 'Almost there.' : 'Looking for the TV. Is the room code right?',
        'joining',
      );
    } else if (!room.game) {
      body = this.host ? this.phoneHostLobby(room, me.id) : this.phoneLobby(room, me.id);
    } else if (room.phonesOnly && room.game.over) {
      body = this.results(room, true);
    } else if (room.game.over) {
      const row = room.result?.standings.find((r) => r.id === me.id);
      const won = room.result?.winners.includes(me.id);
      if (won) buzz(200);
      body = phoneNote(
        won ? '🏆' : '🎉',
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
    } else if (!room.game.players.includes(me.id)) {
      body = room.phonesOnly
        ? this.stage(room)
        : phoneNote('⏭️', 'Game in progress', 'You’ll be in the next one. Watch the TV!', 'spectating');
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
      this.host && room?.game && !room.game.over ? this.hostStrip(room) : null,
      h('div', { class: 'gn-phone-body' }, body),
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

  /** Phones only: the host's pause / skip / end buttons during a game. */
  private hostStrip(room: PublicRoom): HTMLElement {
    const host = this.host!;
    const paused = room.game!.paused;
    return h(
      'div',
      { class: 'gn-host-strip' },
      h(
        'button',
        {
          class: 'gn-btn small',
          type: 'button',
          'data-testid': 'phone-sound',
          'aria-label': isMuted() ? 'Turn music on' : 'Turn music off',
          onclick: () => (setMuted(!isMuted()), this.render(true)),
        },
        isMuted() ? '🔇' : '🔊',
      ),
      h(
        'button',
        {
          class: 'gn-btn small',
          type: 'button',
          'data-testid': paused ? 'resume' : 'pause',
          onclick: () => host.dispatch({ type: paused ? 'resume' : 'pause' }),
        },
        paused ? '▶ Resume' : '❚❚ Pause',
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
        'End',
      ),
    );
  }

  /** Phones only: the host's lobby: invite, players, bots, pick a game, settings, start. */
  private phoneHostLobby(room: PublicRoom, me: string): HTMLElement {
    const host = this.host!;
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
      h(
        'section',
        { class: 'gn-invite' },
        h('div', { class: 'gn-qr small' }, qrSvg(url, `QR code to join room ${room.code}`)),
        h(
          'div',
          {},
          h('p', { class: 'gn-kicker' }, 'Room code'),
          h('div', { class: 'gn-code small', 'data-testid': 'room-code' }, room.code),
          h(
            'button',
            { class: 'gn-btn small', type: 'button', onclick: () => void share() },
            '🔗 Share link',
          ),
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
                      host.dispatch({ type: 'kick', id: p.id }),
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
          onclick: () => host.addBot(),
        },
        '🤖 Add a bot',
      ),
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
              onclick: () => host.dispatch({ type: 'select', game: id }),
            },
            h('b', {}, GAMES[id].title),
            h('small', {}, GAMES[id].tagline),
          ),
        ),
      ),
      h('div', { class: `gn-settings phone game-${room.selected}` }, this.settingsRows(room)),
      h(
        'button',
        {
          class: `gn-btn primary big game-${room.selected}`,
          type: 'button',
          disabled: !enough,
          'data-testid': 'start-game',
          onclick: () => host.dispatch({ type: 'start' }),
        },
        enough ? `Start ${GAMES[room.selected].title}` : `Need ${module.minPlayers} players (add bots?)`,
      ),
      h('button', { class: 'gn-link', type: 'button', onclick: () => this.closeRoom() }, 'Close room'),
    );
  }

  private phoneLobby(room: PublicRoom, me: string): HTMLElement {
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
      }
    });
    return h(
      'div',
      { class: 'gn-phone-stack center', 'data-testid': 'phone-lobby' },
      h('div', { class: 'gn-me-big', style: `--pc:${colorOf(player)}` }, avatar(player, 'lg')),
      h('h2', {}, 'You’re in!'),
      h(
        'p',
        { class: 'gn-hint' },
        `${room.players.length} player${room.players.length === 1 ? '' : 's'} here. ${room.phonesOnly ? 'The host is picking a game on their phone' : 'The host is picking a game'}: `,
        h('b', {}, GAMES[room.selected].title),
        '.',
      ),
      h('div', { class: 'gn-answer-row' }, input, save),
      h(
        'button',
        { class: 'gn-link', type: 'button', onclick: () => confirm('Leave this room?') && this.leaveRoom() },
        'Leave room',
      ),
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

/** Each game's card illustration: simple shapes in its colours. */
function art(id: GameId): HTMLElement {
  const svg = (inner: string) => {
    const el = h('div', { class: 'gn-art' });
    el.innerHTML = `<svg viewBox="0 0 200 120" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
    return el;
  };
  switch (id) {
    case 'reverse':
      return svg(
        '<rect x="22" y="28" width="86" height="50" rx="25" fill="var(--a)"/><path d="M48 78 l-6 16 18-16z" fill="var(--a)"/>' +
          '<rect x="92" y="42" width="86" height="50" rx="25" fill="var(--a2)"/><path d="M152 92 l6 16 -18-16z" fill="var(--a2)"/>' +
          '<path d="M44 53 h40 m-10 -8 l10 8 -10 8" stroke="#0d0f14" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' +
          '<path d="M156 67 h-40 m10 -8 l-10 8 10 8" stroke="#0d0f14" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      );
    case 'quip':
      return svg(
        '<rect x="14" y="22" width="78" height="60" rx="16" fill="var(--a)" transform="rotate(-6 53 52)"/>' +
          '<rect x="108" y="30" width="78" height="60" rx="16" fill="var(--a2)" transform="rotate(6 147 60)"/>' +
          '<circle cx="40" cy="50" r="5" fill="#0d0f14"/><circle cx="56" cy="48" r="5" fill="#0d0f14"/><circle cx="72" cy="46" r="5" fill="#0d0f14"/>' +
          '<circle cx="100" cy="58" r="21" fill="#0d0f14"/>' +
          '<text x="100" y="66" text-anchor="middle" font-size="21" font-weight="800" fill="#f3f4f7">VS</text>',
      );
    case 'bluff':
      return svg(
        '<rect x="34" y="18" width="62" height="86" rx="10" fill="var(--a2)" transform="rotate(-10 65 61)"/>' +
          '<rect x="104" y="18" width="62" height="86" rx="10" fill="var(--a)" transform="rotate(10 135 61)"/>' +
          '<text x="65" y="76" text-anchor="middle" font-size="46" font-weight="800" fill="#0d0f14" transform="rotate(-10 65 61)">?</text>' +
          '<text x="135" y="76" text-anchor="middle" font-size="46" font-weight="800" fill="#0d0f14" transform="rotate(10 135 61)">!</text>',
      );
    case 'sketch':
      return svg(
        '<rect x="30" y="16" width="140" height="92" rx="10" fill="#f3f4f7"/>' +
          '<path d="M48 82 C 62 40, 80 40, 92 70 S 124 96, 150 38" stroke="var(--a)" stroke-width="7" fill="none" stroke-linecap="round"/>' +
          '<circle cx="64" cy="40" r="9" fill="none" stroke="var(--a2)" stroke-width="5"/>' +
          '<path d="M140 90 l26 -26 8 8 -26 26 -12 4z" fill="var(--a2)"/>',
      );
    case 'oddone':
      return svg(
        [40, 78, 116].map((x) => `<circle cx="${x}" cy="60" r="17" fill="var(--a)"/>`).join('') +
          '<circle cx="160" cy="54" r="19" fill="var(--a2)"/>' +
          '<text x="160" y="63" text-anchor="middle" font-size="24" font-weight="800" fill="#0d0f14">?</text>' +
          '<path d="M24 96 h112" stroke="var(--a)" stroke-width="6" stroke-linecap="round" opacity=".5"/>',
      );
    case 'hottakes':
      return svg(
        [
          [58, 1],
          [100, 2],
          [142, 1],
        ]
          .map(([x, n]) => {
            const fill = n === 2 ? 'var(--a2)' : 'var(--a)';
            const top = n === 2 ? 34 : 50;
            return `<circle cx="${x}" cy="${top}" r="13" fill="${fill}"/><path d="M${x! - 20} 96 v-12 a20 20 0 0 1 40 0 v12z" fill="${fill}" transform="translate(0 ${top - 50})"/>`;
          })
          .join('') +
          '<rect x="24" y="94" width="152" height="10" rx="5" fill="#283040"/>' +
          '<path d="M86 14 l6 6 8 -12 8 12 6 -6 -3 12 h-22z" fill="var(--a)"/>',
      );
    case 'doodle':
      return svg(
        '<rect x="14" y="30" width="48" height="36" rx="6" fill="#f3f4f7"/>' +
          '<path d="M22 56 q8 -18 16 -4 t16 -6" stroke="var(--a)" stroke-width="4" fill="none" stroke-linecap="round"/>' +
          '<path d="M68 48 h14 m-6 -6 l6 6 -6 6" stroke="var(--a2)" stroke-width="4" fill="none" stroke-linecap="round"/>' +
          '<rect x="88" y="34" width="40" height="28" rx="14" fill="var(--a2)"/>' +
          '<path d="M134 48 h14 m-6 -6 l6 6 -6 6" stroke="var(--a2)" stroke-width="4" fill="none" stroke-linecap="round"/>' +
          '<rect x="152" y="30" width="36" height="36" rx="6" fill="#f3f4f7"/>' +
          '<path d="M160 58 l8 -16 8 10 6 -6" stroke="var(--a)" stroke-width="4" fill="none" stroke-linecap="round"/>' +
          '<path d="M40 84 q60 26 120 0" stroke="var(--a)" stroke-width="3" fill="none" stroke-dasharray="6 6"/>',
      );
  }
}
