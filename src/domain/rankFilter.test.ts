import { describe, expect, it } from 'vitest';
import { attachRatings, rankRatings } from './html';
import { hasRankData, matchesRank, rankPredicate, replaceFinishedSlots, selectFeaturedGames } from './selection';
import type { GameSummary } from './types';

const base = (id: string, blackRank?: number, whiteRank?: number, live = true): GameSummary => ({
  id, black: 'B' + id, white: 'W' + id, group: 'g', startedAt: id, csaPath: id + '.csa', live, moves: 10, blackRank, whiteRank,
});

describe('rating ranks', () => {
  it('ranks the whole rating table with competition ranking and attaches them to games', () => {
    const ratings = new Map([['A', 4000], ['B', 3900], ['C', 3900], ['D', 3500], ['E', NaN]]);
    expect([...rankRatings(ratings)]).toEqual([['A', 1], ['B', 2], ['C', 2], ['D', 4]]);
    const game = { ...base('x'), black: 'D', white: 'Z', blackRank: undefined, whiteRank: undefined };
    expect(attachRatings([game], ratings)[0]).toMatchObject({ blackRank: 4, blackRate: 3500, whiteRank: undefined });
  });

  it('matches both or either player inside the limit, treating unknown ranks as outside', () => {
    expect(matchesRank(base('a', 1, 20), 20, 'both')).toBe(true);
    expect(matchesRank(base('b', 1, 21), 20, 'both')).toBe(false);
    expect(matchesRank(base('c', 1, 21), 20, 'either')).toBe(true);
    expect(matchesRank(base('d', undefined, 3), 20, 'both')).toBe(false);
    expect(matchesRank(base('e', undefined, 3), 20, 'either')).toBe(true);
    expect(matchesRank(base('f'), 20, 'either')).toBe(false);
  });

  it('applies no filter when disabled or when no rank data is known', () => {
    const games = [base('a', 1, 2), base('b', 30, 40)];
    expect(rankPredicate({ enabled: false, limit: 20, scope: 'both' }, games)).toBeUndefined();
    expect(rankPredicate({ enabled: true, limit: 20, scope: 'both' }, [base('c')])).toBeUndefined();
    expect(hasRankData([base('c')])).toBe(false);
    const predicate = rankPredicate({ enabled: true, limit: 20, scope: 'both' }, games)!;
    expect(games.filter(predicate).map(game => game.id)).toEqual(['a']);
  });

  it('selects and replaces featured games only from eligible games', () => {
    const games = [base('top', 1, 2), base('low', 50, 60), base('mixed', 1, 60)];
    const eligible = (game: GameSummary) => matchesRank(game, 20, 'both');
    expect(selectFeaturedGames(games, 3, eligible).map(game => game.id)).toEqual(['top']);
    const finished = { ...base('done', 1, 1, false) };
    const slots = replaceFinishedSlots([{ id: 'done', pinned: false }], [finished, ...games], new Set(), eligible);
    expect(slots).toEqual([{ id: 'top', pinned: false }]);
  });
});
