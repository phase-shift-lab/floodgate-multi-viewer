import { useSyncExternalStore } from 'react';

export type EngineId = 'micro' | 'mini';
export const ENGINE_IDS: readonly EngineId[] = ['micro', 'mini'];
export const ENGINE_LABELS: Record<EngineId, string> = { micro: 'つようら王11micro', mini: 'つようら王11mini' };
/** Directory under public/engine holding this engine's yaneuraou.js/.wasm and nn.bin. progress.bin is shared. */
export const ENGINE_DIRS: Record<EngineId, string> = { micro: '', mini: 'mini/' };

const KEY = 'fgmv:engine:v1';
const listeners = new Set<() => void>();

function read(): EngineId {
  try { const value = localStorage.getItem(KEY); return value === 'mini' ? 'mini' : 'micro'; } catch { return 'micro'; }
}
let current: EngineId = read();

export function loadEngine(): EngineId { return current; }
export function saveEngine(engine: EngineId): void {
  if (engine === current) return;
  current = engine;
  try { localStorage.setItem(KEY, engine); } catch { /* The choice still applies for this session. */ }
  for (const listener of listeners) listener();
}
export function subscribeEngine(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function useEngine(): EngineId {
  return useSyncExternalStore(subscribeEngine, loadEngine, loadEngine);
}
