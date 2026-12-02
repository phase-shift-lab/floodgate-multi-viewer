import type { GameSummary } from './types';

function rateFloor(game: GameSummary): number {
  return Math.min(game.blackRate ?? -Infinity, game.whiteRate ?? -Infinity);
}

function rateAverage(game: GameSummary): number {
  if (game.blackRate === undefined || game.whiteRate === undefined) return -Infinity;
  return (game.blackRate + game.whiteRate) / 2;
}

export function compareGames(a: GameSummary, b: GameSummary): number {
  return rateFloor(b) - rateFloor(a)
    || rateAverage(b) - rateAverage(a)
    || b.startedAt.localeCompare(a.startedAt);
}

export type RankScope = 'both' | 'either';
export interface RankFilter { enabled: boolean; limit: number; scope: RankScope }
export const DEFAULT_RANK_LIMIT = 20;
export const MAX_RANK_LIMIT = 999;

export function hasRankData(games: GameSummary[]): boolean {
  return games.some((game) => game.blackRank !== undefined || game.whiteRank !== undefined);
}

export function matchesRank(game: GameSummary, limit: number, scope: RankScope): boolean {
  const inside = [game.blackRank, game.whiteRank].map((rank) => rank !== undefined && rank <= limit);
  return scope === 'both' ? inside.every(Boolean) : inside.some(Boolean);
}

/** Returns a predicate only when the filter is on and rating ranks are known; otherwise no filtering applies. */
export function rankPredicate(filter: RankFilter, games: GameSummary[]): ((game: GameSummary) => boolean) | undefined {
  if (!filter.enabled || !hasRankData(games)) return undefined;
  return (game) => matchesRank(game, filter.limit, filter.scope);
}

export function selectFeaturedGames(games: GameSummary[], count: number, eligible?: (game: GameSummary) => boolean): GameSummary[] {
  games = games.filter((game) => (game.live || game.moves !== 0) && (!eligible || eligible(game)));
  const selected: GameSummary[] = [];
  const used = new Map<string, number>();
  const liveGames=games.filter(game=>game.live);
  const groupGames=liveGames.some(game=>game.moves!==0)?liveGames.filter(game=>game.moves!==0):liveGames;
  const groups = [...new Set(groupGames.map(game=>game.group))];
  const primaryGroup = groups
    .map((group) => ({ group, games: groupGames.filter(game=>game.group===group) }))
    .sort((a, b) => b.games.length - a.games.length || compareGames(a.games.sort(compareGames)[0], b.games.sort(compareGames)[0]))[0]?.group;
  const live = games.filter((game) => game.live && (!primaryGroup || game.group === primaryGroup));
  const finished = games.filter((game) => !game.live).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const pool = [...live, ...finished];

  while (selected.length < count && pool.length) {
    pool.sort((a, b) => {
      const duplicateA = (used.get(a.black) ?? 0) + (used.get(a.white) ?? 0);
      const duplicateB = (used.get(b.black) ?? 0) + (used.get(b.white) ?? 0);
      const liveDelta = Number(b.live) - Number(a.live);
      const adjustedFloorA = rateFloor(a) - duplicateA * 25;
      const adjustedFloorB = rateFloor(b) - duplicateB * 25;
      const adjustedAverageA = rateAverage(a) - duplicateA * 25;
      const adjustedAverageB = rateAverage(b) - duplicateB * 25;
      return liveDelta
        || (a.live&&b.live ? Number(a.moves===0)-Number(b.moves===0) : 0)
        || adjustedFloorB - adjustedFloorA
        || adjustedAverageB - adjustedAverageA
        || b.startedAt.localeCompare(a.startedAt);
    });
    const next = pool.shift();
    if (!next) break;
    selected.push(next);
    used.set(next.black, (used.get(next.black) ?? 0) + 1);
    used.set(next.white, (used.get(next.white) ?? 0) + 1);
  }
  return selected;
}

/** Replace only confirmed finished slots, keeping positions and protected views. */
export function replaceFinishedSlots<T extends {id:string;pinned:boolean}>(slots:T[], games:GameSummary[], protectedIds:Set<string>, eligible?:(game:GameSummary)=>boolean): T[] {
  const excluded=new Set(slots.map(slot=>slot.id));
  let changed=false;
  const next=slots.map(slot=>{
    const game=games.find(game=>game.id===slot.id);
    if(slot.pinned || protectedIds.has(slot.id) || !game || game.live)return slot;
    const replacement=selectFeaturedGames(games.filter(game=>!excluded.has(game.id)),1,eligible)[0];
    if(!replacement)return slot;
    excluded.add(replacement.id);changed=true;
    return {...slot,id:replacement.id,pinned:false};
  });
  return changed?next:slots;
}

export function rateLabel(rate?: number): string {
  return rate === undefined || !Number.isFinite(rate) ? 'レート不明' : Math.round(rate).toLocaleString('ja-JP');
}
