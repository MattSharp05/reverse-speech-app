import { asInt, asRecord, type Player } from './module';

/** How a player looks: indices into the drawings and palettes in `ui/gn/cast.ts`. */
export interface Look {
  /** Which character. One of a kind in a room. */
  char: number;
  /** Their colour, also used for their name. One of a kind in a room. */
  color: number;
  /** Behind them in small portraits; 0 is a light tint of their colour. */
  bg: number;
}

export const CHAR_COUNT = 24;
export const COLOR_COUNT = 14;
export const BG_COUNT = 9;

/** The women in the cast, so someone whose pick is taken gets a similar character. */
const WOMEN = new Set([1, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 23]);

const inRange = (value: unknown, count: number): number | null => {
  const n = asInt(value);
  return n !== null && n >= 0 && n < count ? n : null;
};

/** A phone's wish, with anything invalid dropped. */
export function cleanLook(raw: unknown): Partial<Look> {
  const r = asRecord(raw);
  const char = inRange(r.char, CHAR_COUNT);
  const color = inRange(r.color, COLOR_COUNT);
  const bg = inRange(r.bg, BG_COUNT);
  return {
    ...(char !== null ? { char } : {}),
    ...(color !== null ? { color } : {}),
    ...(bg !== null ? { bg } : {}),
  };
}

export const charOf = (p: Pick<Player, 'char' | 'color'>): number => p.char ?? p.color;

/** The wish where it's free, otherwise the closest thing nobody else in `others` has. */
export function freeLook(others: Player[], wish: Partial<Look> = {}): Look {
  const chars = new Set(others.map(charOf));
  const colors = new Set(others.map((p) => p.color));
  const all = Array.from({ length: CHAR_COUNT }, (_, i) => i).filter((c) => !chars.has(c));
  const alike = wish.char === undefined ? all : all.filter((c) => WOMEN.has(c) === WOMEN.has(wish.char!));
  const char = wish.char !== undefined && !chars.has(wish.char) ? wish.char : (alike[0] ?? all[0] ?? 0);
  let color = wish.color ?? 0;
  for (let i = 0; i < COLOR_COUNT && colors.has(color); i++) color = (color + 1) % COLOR_COUNT;
  return { char, color, bg: wish.bg ?? 0 };
}
