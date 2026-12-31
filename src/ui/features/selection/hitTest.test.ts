import { describe, expect, it } from 'vitest';
import { isLeftPanelHover } from './hitTest';
import type { HoverTarget } from './hitTest';

describe('isLeftPanelHover', () => {
  it.each<HoverTarget>([
    'mapper', 'leaderboard-global', 'leaderboard-local', 'leaderboard-0', 'leaderboard-12',
    'board-sort-dropdown', 'board-mods-toggle', 'board-sort-option-1',
  ])('is true for %s', (target) => {
    expect(isLeftPanelHover(target)).toBe(true);
  });

  it.each<HoverTarget | null>([
    'map-3', 'difficulty-3-1', 'sort-option-1', 'sort-dropdown', 'collection-option-0', 'collection-dropdown',
    'search', 'uploadRtm', 'home', 'retry-button', { type: 'no-maps-browse-button' }, null,
  ])('is false for %j', (target) => {
    expect(isLeftPanelHover(target)).toBe(false);
  });
});
