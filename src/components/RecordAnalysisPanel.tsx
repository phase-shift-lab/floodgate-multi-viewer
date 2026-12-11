import { useContext, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { boardAt, formatMoveInGame } from '../domain/csa';
import { scoreLabel } from '../domain/localEvaluation';
import { positionKey, validatedPv } from '../domain/studyRules';
import type { ParsedGame } from '../domain/types';
import { RecordAnalysis, RECORD_TIMES, type RecordSeconds } from '../engine/recordAnalysis';
import { clearRecordRecovery, peekRecordRecovery, saveRecordRecovery, takeRecordRecovery } from '../engine/recordRecovery';
import { isAnalysisReloadPending, retryAnalysisPreparation } from '../engine/isolation';
import { localAnalysis } from '../engine/localAnalysis';
import { ShogiBoard } from './ShogiBoard';
import { MoveList } from './MoveList';
import { RecordExport } from './RecordExport';
import { createPortal } from 'react-dom';
import { RecordChartTarget, useWorkspace } from './WorkspaceContext';
import { ENGINE_LABELS, useEngine } from '../data/engineChoice';

export function RecordAnalysisPanel({game,owner,active,onPrepare,ply=0,onPick,isVariation=false,recordSelector,recordFooter,headerTarget,embedded=false,onBusyChange,moveExtras,onShare,showChartMarker=true}:{game:ParsedGame;owner:string;active:boolean;onPrepare?:(signal?:AbortSignal)=>Promise<boolean>;ply?:number;onPick?:(ply:number,game:ParsedGame)=>void;isVariation?:boolean;recordSelector?:ReactNode;recordFooter?:ReactNode;headerTarget?:HTMLDivElement|null;embedded?:boolean;onBusyChange?:(busy:boolean)=>void;moveExtras?:(ply:number)=>ReactNode;onShare?:()=>Promise<string>;showChartMarker?:boolean}) {
  const engineLabel = ENGINE_LABELS[useEngine()];
  const workspace=useWorkspace();
  const chartTarget = useContext(RecordChartTarget);
  const foreground=!embedded||Boolean(workspace?.selected);
  const [controller]=useState(()=>new RecordAnalysis());
  const state=useSyncExternalStore(controller.subscribe,controller.getState);
  const [seconds,setSeconds]=useState<RecordSeconds>(()=>peekRecordRecovery(owner)?.seconds??1);
  const [selection,setSelection]=useState<{ply:number;origin:number}>();
  const scrollPositionRef=useRef<number|undefined>(undefined);
  const setSelected=(next:number)=>setSelection({ply:next,origin:ply});
  const [resultView,setResultView]=useState<'list'|'position'>('list');
  const [recovered]=useState(()=>peekRecordRecovery(owner));
  const snapshot=state.game??game;
  const requestedPly=!embedded&&selection&&(state.game||selection.origin===ply)?selection.ply:ply;
  const selected=Math.max(0,Math.min(requestedPly,snapshot.moveList.length));
  const board=useMemo(()=>boardAt(snapshot,selected),[snapshot,selected]);
  const result=state.results[selected];
  const busy=state.phase==='preparing'||state.phase==='running';
  const start=async(resume=false,restored?:typeof recovered)=>{
    const target=resume&&state.game?state.game:restored?.game??game;
    const duration=resume?state.seconds:restored?.seconds??seconds;
    if(!resume&&!embedded)setSelected(0);
    // An explicit start/retry can clear a previous failure; never retry errors automatically.
    retryAnalysisPreparation();localAnalysis.retry();
    await controller.start(target,duration,async signal=>{
      if(globalThis.crossOriginIsolated)return true;
      try {
        saveRecordRecovery(owner,target,duration);
        const ready=await onPrepare?.(signal)??false;
        if(ready)clearRecordRecovery(owner);
        return ready;
      }catch(error){clearRecordRecovery(owner);throw error;}
    },resume);
  };
  const recover=useEffectEvent(()=>{takeRecordRecovery(owner);void start(false,recovered);});
  useEffect(()=>{
    const hidden=()=>{if(document.hidden&&!isAnalysisReloadPending()){controller.stop('paused');clearRecordRecovery(owner);}};
    document.addEventListener('visibilitychange',hidden);
    return()=>{document.removeEventListener('visibilitychange',hidden);controller.stop();if(!isAnalysisReloadPending())clearRecordRecovery(owner);};
  },[controller,owner]);
  useEffect(()=>{if(!active||!foreground){controller.stop();clearRecordRecovery(owner);}},[active,foreground,controller,owner]);
  const reportBusy=useEffectEvent((value:boolean)=>onBusyChange?.(value));
  useEffect(()=>{reportBusy(busy);return()=>reportBusy(false);},[busy]);
  // Only a verified shared-memory preparation reload may restart the explicitly requested run.
  useEffect(()=>{
    if(!recovered)return;
    let cancelled=false;
    queueMicrotask(()=>{if(!cancelled)recover();});
    return()=>{cancelled=true;};
  },[recovered]);
  const total=snapshot.moveList.length+1;
  const phases={idle:'開始前',preparing:'棋譜の検証・解析準備中',running:'解析中',stopped:'停止中',paused:'非表示のため一時停止',done:'全棋譜の解析完了',error:'解析停止'};
  const remaining=Math.ceil((total-state.results.length)*(busy?state.seconds:seconds)/60);
  const changed=Boolean(state.game&&(snapshot.sourceText!==game.sourceText||snapshot.moveList.length!==game.moveList.length||snapshot.moveList.some((m,i)=>m.raw!==game.moveList[i]?.raw)));
  const resumable=Boolean(state.game&&state.phase!=='done'&&seconds===state.seconds);
  const pick=(ply:number)=>{setSelected(ply);setResultView('position');};
  if(!active)return null;
  const analysisControls=<div className="record-analysis-settings"><select aria-label="全棋譜の解析時間" value={seconds} disabled={busy} onChange={event=>setSeconds(Number(event.target.value) as RecordSeconds)}>{RECORD_TIMES.map(time=><option key={time} value={time}>{time}秒</option>)}</select><button disabled={!onPrepare} onClick={()=>{if(busy){controller.stop();clearRecordRecovery(owner);}else void start(resumable,undefined);}}>{busy?'停止':resumable?'再開':'解析'}</button></div>;
  const chartX = (ply: number) => 10 + 580 * ply / Math.max(1, total - 1);
  const scorePoints = state.results.flatMap(({score}, ply) => {
    if (!score) return [];
    const value = score.kind === 'mate' ? Math.sign(score.value) * 3000 : score.value;
    return [{ply, x: chartX(ply), y: 65 - Math.max(-3000, Math.min(3000, value)) / 3000 * 50}];
  });
  const chartPoints = scorePoints.map(({x, y}) => `${x},${y}`).join(' ');
  const markerPly = chartTarget && showChartMarker && requestedPly <= snapshot.moveList.length && (
    !changed || (snapshot.id === game.id && positionKey(snapshot.initial) === positionKey(game.initial) &&
      snapshot.moveList.slice(0, requestedPly).every((move, index) => move.raw === game.moveList[index]?.raw))
  ) ? selected : undefined;
  const markerX = markerPly === undefined ? undefined : chartX(markerPly);
  if(embedded)return <section className="record-analysis embedded-record" aria-label="全棋譜解析">
    {foreground&&workspace?.controlsTarget&&createPortal(analysisControls,workspace.controlsTarget)}
    {chartTarget && scorePoints.length > 0 && createPortal(
      <svg className="record-score-chart board-score-chart" viewBox="0 0 600 130" preserveAspectRatio="none"
        role="img" aria-label={`先手基準の評価値推移${markerPly === undefined ? '' : `、現在 ${markerPly}手`}。勝率ではありません。`}>
        <line x1="10" y1="65" x2="590" y2="65" stroke="currentColor" opacity=".3"/>
        <polyline fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" points={chartPoints}/>
        {scorePoints.length === 1 && <circle cx={scorePoints[0].x} cy={scorePoints[0].y} r="5" fill="var(--accent)"/>}
        {markerX !== undefined && <line x1={markerX} y1="5" x2={markerX} y2="125" stroke="currentColor" strokeDasharray="3 3" vectorEffect="non-scaling-stroke"/>}
      </svg>, chartTarget)}
    <div className="inline-record-header"><strong>{isVariation?'変化':'棋譜'}</strong><span>{selected} / {snapshot.moveList.length}手</span></div>
    <RecordExport game={snapshot} isVariation={isVariation} onShare={onShare} headerTarget={headerTarget}/>
    <div className="inline-record-scroll">
      {changed&&<p className="record-analysis-note">新しい棋譜・変化があります。<button onClick={()=>{controller.clear();clearRecordRecovery(owner);}}>最新の棋譜を表示</button></p>}
      {state.game&&<><p role="status" aria-label="全棋譜解析の状態">{phases[state.phase]} · {state.results.length} / {total}局面</p><progress aria-label="全棋譜解析の進捗" value={state.results.length} max={total}/>{state.message&&<p role="alert">{state.message}</p>}
        {!chartTarget && <svg className="record-score-chart" viewBox="0 0 600 130" role="img" aria-label="先手基準の評価値推移。勝率ではありません。"><line x1="10" y1="65" x2="590" y2="65" stroke="currentColor" opacity=".3"/><polyline fill="none" stroke="var(--accent)" strokeWidth="2" points={chartPoints}/></svg>}</>}
      <MoveList scrollPositionRef={scrollPositionRef} moveExtras={changed?undefined:moveExtras} game={snapshot} ply={selected} active={active} onPick={next=>onPick?.(next,snapshot)} scores={state.game?state.results.map(entry=>entry.score):undefined}/>
      {result&&<details className="inline-record-pv"><summary>この手の解析結果</summary><ol>{result.candidates.map(candidate=><li key={candidate.rank}><strong>第{candidate.rank}候補 {scoreLabel(candidate.score)}</strong><p>{validatedPv(board,candidate.pv,12).labels.join(' → ')||'読み筋なし'}</p></li>)}</ol></details>}
      {(recordSelector||recordFooter||state.game)&&<div className="record-actions">{recordSelector}{recordFooter}{state.game&&<button disabled={busy||!onPrepare} onClick={()=>void start(false,undefined)}>最初から解析</button>}</div>}
    </div>
  </section>;
  return <section className="record-analysis" aria-label="全棋譜解析">
    <RecordExport game={snapshot} isVariation={isVariation} headerTarget={headerTarget}/>
    <div className="record-toolbar">{recordSelector}
    <div className="record-analysis-settings"><select aria-label="全棋譜の解析時間" value={seconds} disabled={busy} onChange={event=>setSeconds(Number(event.target.value) as RecordSeconds)}>{RECORD_TIMES.map(time=><option key={time} value={time}>{time}秒</option>)}</select>
      <button disabled={!onPrepare} onClick={()=>{if(busy){controller.stop();clearRecordRecovery(owner);}else void start(resumable,undefined);}}>{busy?'停止':resumable?'再開':'解析'}</button>
    </div></div>
    <div className="record-analysis-view" role="group" aria-label="解析結果の表示"><button aria-pressed={resultView==='list'} onClick={()=>setResultView('list')}>棋譜一覧</button><button aria-pressed={resultView==='position'} onClick={()=>setResultView('position')}>選択局面・読み筋</button></div>
    <div className={'record-analysis-results is-'+resultView}>
      <div className="record-position"><div className="record-position-summary"><strong>{selected}手目 {selected?formatMoveInGame(snapshot,selected):'開始局面'} · {board.turn==='+'?'▲先手番':'△後手番'}</strong>
        <output aria-label="選択局面の解析評価値">{result?.score?scoreLabel(result.score):state.results[selected]?'評価なし':'未解析'}</output></div>
        <div className="record-board-slot"><ShogiBoard state={board} flipped={false} lastMove={snapshot.moveList[selected-1]} locked/></div>
        {onPick&&<button onClick={()=>onPick(selected,snapshot)}>盤面に表示</button>}
        <ol className="record-pv">{result?.candidates.map(candidate=><li key={candidate.rank}><strong>第{candidate.rank}候補 {scoreLabel(candidate.score)}</strong><p>{validatedPv(board,candidate.pv,12).labels.join(' → ')||'読み筋なし'}</p></li>)}</ol>
      </div>
      <div className="record-list">
        {changed&&<p className="record-analysis-note">新しい棋譜・変化があります。表示・コピー・DLは解析開始時点の手順です。<button onClick={()=>{controller.clear();clearRecordRecovery(owner);setResultView('list');}}>最新の棋譜を表示</button></p>}
        {state.game&&<>
        <p role="status" aria-label="全棋譜解析の状態">{phases[state.phase]} · {state.results.length} / {total}局面{state.game&&` · 開始時点の${snapshot.moveList.length}手まで`}</p>
        <progress aria-label="全棋譜解析の進捗" value={state.results.length} max={total}/>
        {state.message&&<p role="alert">{state.message}</p>}
        {state.results.length>0&&<svg className="record-score-chart" viewBox="0 0 600 130" role="img" aria-label="先手基準の評価値推移。上下3000で表示を制限し、詰みは端に表示。勝率ではありません。">
          <line x1="10" y1="65" x2="590" y2="65" stroke="currentColor" opacity=".3"/>
          <text x="12" y="15">先手優勢</text><text x="12" y="122">後手優勢</text>
          <polyline fill="none" stroke="var(--accent)" strokeWidth="2" points={chartPoints}/>
          {scorePoints.map(({ply,x,y})=><circle key={ply} cx={x} cy={y} r={selected===ply?5:2} fill="currentColor"/>)}
        </svg>}
        </>}
        <MoveList game={snapshot} ply={selected} active={active} onPick={pick} scores={state.game?state.results.map(result=>result.score):undefined}/>
        <details className="record-analysis-note"><summary>解析の詳細</summary>{engineLabel} · 先手基準。1局面ずつ端末で解析します。探索時間の目安は残り約{remaining}分＋準備時間です。CPU・電池を使用します。閉じると停止し、結果はこのタブ内だけに保持します。再読み込みで結果は消えます。{state.game&&<button disabled={busy||!onPrepare} onClick={()=>void start(false,undefined)}>最初から解析</button>}</details>
        {recordFooter}
      </div>
    </div>
  </section>;
}
