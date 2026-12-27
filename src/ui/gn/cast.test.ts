import { describe, expect, it } from 'vitest';
import { MAX_PLAYERS } from '../../platform/room';
import { GAME_IDS } from '../../games/registry';
import { dubsSvg, gameIconSvg, GUEST_COUNT, guestSvg } from './cast';
import { PLAYER_COLORS } from './core';

describe('the cast', () => {
  it('has a character and a colour for every seat', () => {
    expect(GUEST_COUNT).toBe(MAX_PLAYERS);
    expect(new Set(PLAYER_COLORS).size).toBe(MAX_PLAYERS);
    const drawn = PLAYER_COLORS.map((_, i) => guestSvg(i, '#fff'));
    expect(new Set(drawn).size).toBe(MAX_PLAYERS);
  });

  it('draws Dubs in every mood and an icon for every game', () => {
    for (const mood of ['idle', 'happy', 'shocked', 'thinking'] as const) {
      expect(dubsSvg(mood)).toContain(`data-mood="${mood}"`);
      expect(dubsSvg(mood)).toMatch(new RegExp(`data-for="[^"]*${mood}`));
    }
    for (const id of GAME_IDS) expect(gameIconSvg(id)).not.toContain('undefined');
  });
});
