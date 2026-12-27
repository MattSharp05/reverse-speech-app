import type { Ctx } from '../platform/module';
import { shuffle } from '../platform/rng';
import { normalizeAnswer } from '../platform/text';
import type { ContentLibrary, Maturity } from './schema';

type Item = { id: string; text?: string; word?: string };
type Filter<T> = (item: T) => boolean;

const textOf = (i: Item) => normalizeAnswer(i.text ?? i.word ?? i.id) || i.id;

/**
 * `count` items for a game, none of them (by id or wording) seen in this room before. Ones that
 * match `filter` and weren't used in recent rooms come first, then recent ones, then whatever
 * `wider` allows. Only when all of those have run out do prompts repeat, longest ago first.
 */
export function deal<T extends Item>(
  items: readonly T[],
  count: number,
  ctx: Pick<Ctx, 'rng' | 'content' | 'used'>,
  filter: Filter<T> = () => true,
  wider?: Filter<T>,
): T[] {
  const used = [...(ctx.used ?? [])];
  const usedAt = new Map(used.map((id, i) => [id, i]));
  const usedTexts = new Set(items.filter((i) => usedAt.has(i.id)).map(textOf));
  const unseen = items.filter((i) => !usedTexts.has(textOf(i)));
  const tier = (f: Filter<T>, recent: boolean) =>
    shuffle(
      unseen.filter((i) => f(i) && ctx.content.recent.has(i.id) === recent),
      ctx.rng,
    );
  const fresh = [filter, ...(wider ? [wider] : [])].flatMap((f) => [...tier(f, false), ...tier(f, true)]);
  const repeats = items
    .filter((i) => filter(i) && usedAt.has(i.id))
    .sort((a, b) => usedAt.get(a.id)! - usedAt.get(b.id)!);
  const texts = new Set<string>();
  const dealt: T[] = [];
  for (const item of [...fresh, ...repeats]) {
    if (dealt.length >= count) break;
    if (texts.has(textOf(item))) continue;
    texts.add(textOf(item));
    dealt.push(item);
  }
  return dealt;
}

export const maturityOk = (setting: string | number, item: { maturity: Maturity }): boolean =>
  setting === 'adult' || item.maturity === 'family';

export const categoryOk = (setting: string | number, item: { category: string }): boolean =>
  setting === 'any' || item.category === setting;

export function categories(library: ContentLibrary, kind: 'quip' | 'bluff' | 'sketch'): string[] {
  return [...new Set(library[kind].map((i) => i.category))].sort();
}
