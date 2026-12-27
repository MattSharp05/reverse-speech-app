import type { GameId, Player, PlayerId } from '../platform/module';
import type { Look } from '../platform/look';
import type { GameResult, RoomAction, RoomState } from '../platform/room';
import type { Sealed } from './crypto';
import type { ClipMessage } from './protocol';

/** A sealed value, or (dev without WebCrypto only) a plain one. */
export type Box = Sealed | { plain: unknown };

/**
 * Game Night messages on channel `gn:CODE`. The TV (host) owns the room: phones say hello and
 * send sealed actions; the TV sends one `state` per change (and a heartbeat) with the public
 * room and a sealed slot per player.
 */
export type GnMessage =
  /** A phone: "I'm here" (every couple of seconds). `pub` is null without WebCrypto (dev). */
  | {
      t: 'hello';
      from: PlayerId;
      pub: string | null;
      name: string;
      /** The character they'd like (they get the closest free one). */
      look?: Partial<Look>;
      /** Has no state yet: send it now. */ sync?: boolean;
    }
  | {
      t: 'state';
      from: 'host';
      /** The TV's public key (null without WebCrypto). */
      host: string | null;
      /** The TV's clock, so phones show the same countdown. */
      now: number;
      rev: number;
      room: PublicRoom;
      /** Each player's private view, sealed for them (or plain, dev only). */
      priv: Record<PlayerId, Box>;
    }
  /** A phone's action: sealed `{ id, action }` (or plain, dev only). */
  | { t: 'act'; from: PlayerId; box: Box }
  | ClipMessage
  | { t: 'need'; from: string; ids: string[] };

export interface PublicPlayer extends Player {
  online: boolean;
}

/** What everyone may see: the TV renders this, and so does every phone. */
export interface PublicRoom {
  code: string;
  players: PublicPlayer[];
  kicked: PlayerId[];
  selected: GameId;
  game: {
    id: GameId;
    /** Counts up with every game started in the room. */
    n: number;
    players: PlayerId[];
    over: boolean;
    paused: boolean;
    view: unknown;
  } | null;
  result: GameResult | null;
  wins: Record<PlayerId, number>;
  /** No TV: phones show the stage themselves. */
  phonesOnly: boolean;
  /** Who runs the room from their phone, if anyone. */
  controller: PlayerId | null;
  /** How to play, showing before a game that's new to this room. */
  tutorial: RoomState['tutorial'];
}

/** For whoever runs the room: the selected game's settings and the categories it can use. */
export interface ControlView {
  settings: Record<string, string | number>;
  categories: string[];
}

/** One player's sealed slot. */
export interface PrivateSlot {
  /** Action ids the TV has applied (or turned away): stop resending them. */
  acked: string[];
  /** The game's private view for this player (null outside a game they play). */
  view: unknown;
  /** Audio clips this phone should fetch (Reverse). */
  clips: string[];
  /** Set for the player who runs the room. */
  control: ControlView | null;
}

/** What a phone may ask for: room actions a player may take. */
export type PlayerAction =
  | { type: 'rename'; name: string }
  | { type: 'look'; look: Partial<Look> }
  /** Done reading how to play. */
  | { type: 'ready' }
  | { type: 'play'; action: unknown }
  /** Running the room; ignored unless the TV put this player in charge. */
  | { type: 'control'; action: ControlAction };

/** What the TV can do in the lobby and during a game, and so can the player in charge. */
export type ControlAction =
  | Extract<
      RoomAction,
      {
        type: 'select' | 'setting' | 'start' | 'restart' | 'lobby' | 'pause' | 'resume' | 'skip' | 'kick';
      }
    >
  | { type: 'addBot' };
