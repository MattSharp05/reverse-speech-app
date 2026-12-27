import { describe, expect, it } from 'vitest';
import { BG_COUNT, CHAR_COUNT, COLOR_COUNT } from '../../platform/look';
import { MAX_PLAYERS } from '../../platform/room';
import { GAME_IDS } from '../../games/registry';
import { dubsSvg, gameIconSvg, GUEST_COUNT, guestSvg } from './cast';
import { BACKGROUNDS, PLAYER_COLORS } from './core';

describe('the cast', () => {
  it('has as many characters and colours as the rules hand out, all different', () => {
    expect(GUEST_COUNT).toBe(CHAR_COUNT);
    expect(BACKGROUNDS).toHaveLength(BG_COUNT);
    expect(PLAYER_COLORS).toHaveLength(COLOR_COUNT);
    expect(COLOR_COUNT).toBeGreaterThanOrEqual(MAX_PLAYERS);
    expect(new Set(PLAYER_COLORS).size).toBe(COLOR_COUNT);
    const drawn = Array.from({ length: GUEST_COUNT }, (_, i) => guestSvg(i, '#fff'));
    expect(new Set(drawn).size).toBe(GUEST_COUNT);
  });

  it('draws Dubs in every mood and an icon for every game', () => {
    for (const mood of ['idle', 'happy', 'shocked', 'thinking'] as const) {
      expect(dubsSvg(mood)).toContain(`data-mood="${mood}"`);
      expect(dubsSvg(mood)).toMatch(new RegExp(`data-for="[^"]*${mood}`));
    }
    for (const id of GAME_IDS) expect(gameIconSvg(id)).not.toContain('undefined');
  });
});
