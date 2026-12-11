import {act,cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {parseCsa} from '../domain/csa';
import {localAnalysis,type AnalysisState} from '../engine/localAnalysis';
import {RecordAnalysisPanel} from './RecordAnalysisPanel';
import {BoardSurface} from './BoardSurface';
import {isAnalysisReloadPending} from '../engine/isolation';
import {WorkspaceContext} from './WorkspaceContext';

vi.mock('../engine/localAnalysis',()=>({localAnalysis:{request:vi.fn(),reserve:vi.fn(()=>vi.fn()),retry:vi.fn()}}));
vi.mock('../engine/isolation',()=>({preparationRecovery:undefined,retryAnalysisPreparation:vi.fn(),isAnalysisReloadPending:vi.fn(()=>false)}));
const game=parseCsa('V2.2\nN+A\nN-B\nPI\n+\n+7776FU\n-3334FU');
let update:(state:AnalysisState)=>void;
beforeEach(()=>{
  Element.prototype.scrollIntoView=vi.fn();
  vi.mocked(isAnalysisReloadPending).mockReturnValue(false);
  Object.defineProperty(document,'hidden',{configurable:true,value:false});
  vi.stubGlobal('crossOriginIsolated',true);
  vi.mocked(localAnalysis.request).mockImplementation((_key,_position,_turn,callback)=>{update=callback;return vi.fn();});
});
afterEach(()=>{cleanup();vi.clearAllMocks();vi.unstubAllGlobals();sessionStorage.clear();});
it('embedded record picks directly without a duplicate preview and moves controls to the selected toolbar',()=>{
 const target=document.createElement('div');document.body.append(target);const onPick=vi.fn();
 const view=render(<WorkspaceContext.Provider value={{layout:'auto',selected:true,controlsTarget:target}}><RecordAnalysisPanel embedded game={game} owner="embedded" active ply={2} onPrepare={async()=>true} onPick={onPick}/></WorkspaceContext.Provider>);
 expect(screen.queryByRole('grid')).toBeNull();expect(target.querySelector('button')).toHaveTextContent('解析');expect(localAnalysis.request).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:/^1\./}));expect(onPick).toHaveBeenCalledWith(1,game);
 view.rerender(<WorkspaceContext.Provider value={{layout:'auto',selected:false,controlsTarget:target}}><RecordAnalysisPanel embedded game={game} owner="embedded" active onPrepare={async()=>true}/></WorkspaceContext.Provider>);
 expect(target).toBeEmptyDOMElement();view.unmount();target.remove();
});
it('embedded analysis stops when another panel becomes selected',async()=>{
 const target=document.createElement('div');document.body.append(target);
 const renderPanel=(selected:boolean)=><WorkspaceContext.Provider value={{layout:'auto',selected,controlsTarget:target}}><RecordAnalysisPanel embedded game={game} owner="selected" active onPrepare={async()=>true}/></WorkspaceContext.Provider>;
 const view=render(renderPanel(true));await act(async()=>{fireEvent.click(target.querySelector('button')!);});
 expect(localAnalysis.request).toHaveBeenCalled();view.rerender(renderPanel(false));expect(screen.getByRole('status',{name:'全棋譜解析の状態'})).toHaveTextContent('停止中');
 view.unmount();target.remove();
});
it('moves the chart below the board only in a single-board workspace and tracks the current move',async()=>{
 const toolbar=document.createElement('div');
 document.body.append(toolbar);
 const panel=(singleBoard:boolean,ply:number,showChartMarker=true)=>
  <WorkspaceContext.Provider value={{layout:'auto',selected:true,singleBoard,controlsTarget:toolbar}}>
   <BoardSurface label="対局" caption="棋譜" evaluation={null} board={null} controls={null} modal={null}
    record={<RecordAnalysisPanel embedded game={game} owner="chart" active ply={ply}
     showChartMarker={showChartMarker} onPrepare={async()=>true}/>}/>
  </WorkspaceContext.Provider>;
 const view=render(panel(true,0));
 try {
  const chartSlot=view.container.querySelector<HTMLElement>('.board-chart-slot')!;
  const record=screen.getByRole('complementary',{name:'棋譜と全棋譜解析'});
  expect(chartSlot).toBeEmptyDOMElement();
  await act(async()=>{fireEvent.click(within(toolbar).getByRole('button',{name:'解析'}));});
  expect(chartSlot).toBeEmptyDOMElement();
  await act(async()=>{update({phase:'done',score:{kind:'cp',value:40,depth:8}});});
  expect(within(chartSlot).getByRole('img')).toHaveAccessibleName(/現在 0手/);
  expect(within(record).queryByRole('img')).toBeNull();
  view.rerender(panel(true,1));
  expect(within(chartSlot).getByRole('img')).toHaveAccessibleName(/現在 1手/);
  view.rerender(panel(true,1,false));
  expect(within(chartSlot).getByRole('img')).toHaveAccessibleName('先手基準の評価値推移。勝率ではありません。');
  view.rerender(panel(false,1));
  expect(chartSlot).toBeEmptyDOMElement();
  expect(within(record).getByRole('img')).toBeInTheDocument();
 } finally {
  view.unmount();
  toolbar.remove();
 }
});
it('opens as a score sheet without starting analysis and navigates the selected move',()=>{
 const onPick=vi.fn();render(<RecordAnalysisPanel game={game} owner="idle" active ply={2} onPrepare={async()=>true} onPick={onPick}/>);
 expect(localAnalysis.request).not.toHaveBeenCalled();
 expect(screen.queryByRole('progressbar')).toBeNull();expect(screen.queryByRole('img')).toBeNull();
 expect(screen.getByRole('button',{name:/^2\./})).toHaveAttribute('aria-current','step');
 fireEvent.click(screen.getByRole('button',{name:/^1\./}));expect(onPick).not.toHaveBeenCalled();
 expect(screen.getByRole('grid',{name:'将棋盤 1手目'})).toBeInTheDocument();fireEvent.click(screen.getByText('盤面に表示'));expect(onPick).toHaveBeenCalledWith(1,game);
});
it('embedded record stays on the board move through mate results and follows subsequent navigation',async()=>{
 const target=document.createElement('div');document.body.append(target);const onPick=vi.fn();
 const panel=(ply:number,active=true)=><WorkspaceContext.Provider value={{layout:'auto',selected:true,controlsTarget:target}}><RecordAnalysisPanel embedded game={game} owner="mate-selection" active={active} ply={ply} onPrepare={async()=>true} onPick={onPick}/></WorkspaceContext.Provider>;
 const view=render(panel(2));
 await act(async()=>{fireEvent.click(target.querySelector('button')!);});
 const scroller=()=>view.container.querySelector<HTMLElement>('.inline-record-scroll')!;
 scroller().scrollTop=175;fireEvent.scroll(scroller());
 expect(screen.getByRole('button',{name:/^2\./})).toHaveAttribute('aria-current','step');
 for(const value of [1,0,0]) {
  await act(async()=>{update({phase:'done',score:{kind:'mate',value,depth:1}});});
  expect(screen.getByRole('button',{name:/^2\./})).toHaveAttribute('aria-current','step');
  expect(scroller().scrollTop).toBe(175);
 }
 expect(onPick).not.toHaveBeenCalled();
 view.rerender(panel(2,false));expect(view.container.querySelector('.inline-record-scroll')).toBeNull();
 view.rerender(panel(2));
 await act(async()=>{await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));});
 expect(scroller().scrollTop).toBe(175);
 view.rerender(panel(1));expect(screen.getByRole('button',{name:/^1\./})).toHaveAttribute('aria-current','step');
 fireEvent.click(screen.getByRole('button',{name:/^0\./}));expect(onPick).toHaveBeenCalledWith(0,expect.objectContaining({moveList:game.moveList}));
 view.unmount();target.remove();
});
it('keeps list, copy and navigation on the frozen record when new moves arrive, and refreshes explicitly',async()=>{
 const writeText=vi.fn().mockResolvedValue(undefined),onPick=vi.fn();
 vi.stubGlobal('navigator',{clipboard:{writeText}});
 const props={game,owner:'live',active:true,onPrepare:async()=>true,onPick};
 const view=render(<RecordAnalysisPanel {...props}/>);
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'解析'}));});
 await act(async()=>{update({phase:'done',score:{kind:'cp',value:40,depth:8}});});
 const latest=parseCsa(game.sourceText+'\n+2726FU');view.rerender(<RecordAnalysisPanel {...props} game={latest}/>);
 expect(screen.queryByRole('button',{name:/^3\./})).toBeNull();
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'コピー'}));});
 expect(writeText.mock.calls[0][0]).not.toContain('３六歩');expect(writeText.mock.calls[0][0]).not.toContain('２六歩');
 fireEvent.click(screen.getByRole('button',{name:/^1\./}));fireEvent.click(screen.getByText('盤面に表示'));
 expect(onPick).toHaveBeenCalledWith(1,expect.objectContaining({moveList:game.moveList}));
 const calls=vi.mocked(localAnalysis.request).mock.calls.length;
 fireEvent.click(screen.getByText('最新の棋譜を表示'));
 expect(screen.getByRole('button',{name:/^3\./})).toBeInTheDocument();expect(screen.queryByRole('progressbar')).toBeNull();
 expect(localAnalysis.request).toHaveBeenCalledTimes(calls);
});
it('starts explicitly, shows per-ply results on the matching frozen board, and preserves results on closing',async()=>{
  const props={game,owner:'test',active:true,onPrepare:vi.fn(async()=>true)};
  const view=render(<RecordAnalysisPanel {...props}/>);
  expect(localAnalysis.request).not.toHaveBeenCalled();
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'解析'}));});
  await act(async()=>{update({phase:'done',score:{kind:'cp',value:40,depth:8}});});
  expect(screen.getByRole('progressbar',{name:'全棋譜解析の進捗'})).toHaveAttribute('value','1');
  fireEvent.click(screen.getByRole('button',{name:/^1\./}));
  expect(screen.getByRole('grid',{name:'将棋盤 1手目'})).toBeInTheDocument();
  expect(screen.getByLabelText('選択局面の解析評価値')).toHaveTextContent('未解析');
  view.rerender(<RecordAnalysisPanel {...props} active={false}/>);
  view.rerender(<RecordAnalysisPanel {...props}/>);
  expect(screen.getByRole('status',{name:'全棋譜解析の状態'})).toHaveTextContent('停止中');
  expect(screen.getByRole('progressbar',{name:'全棋譜解析の進捗'})).toHaveAttribute('value','1');
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'再開'}));});
  expect(vi.mocked(localAnalysis.request).mock.lastCall?.[1]).toContain('moves 7g7f');
});
it('pauses on visibility loss without restarting when visible again',async()=>{
  render(<RecordAnalysisPanel game={game} owner="visibility" active onPrepare={async()=>true}/>);
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'解析'}));});
  const count=vi.mocked(localAnalysis.request).mock.calls.length;
  Object.defineProperty(document,'hidden',{configurable:true,value:true});
  act(()=>{document.dispatchEvent(new Event('visibilitychange'));});
  Object.defineProperty(document,'hidden',{configurable:true,value:false});
  act(()=>{document.dispatchEvent(new Event('visibilitychange'));});
  expect(screen.getByRole('status',{name:'全棋譜解析の状態'})).toHaveTextContent('一時停止');
  expect(localAnalysis.request).toHaveBeenCalledTimes(count);
});
it('removes its pending reload request when closed during preparation',async()=>{
  vi.stubGlobal('crossOriginIsolated',false);
  const props={game,owner:'preparing',active:true,onPrepare:vi.fn(()=>new Promise<boolean>(()=>{}))};
  const view=render(<RecordAnalysisPanel {...props}/>);
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'解析'}));});
  expect(sessionStorage.getItem('fgmv:record-preparation:v1')).toContain('preparing');
  view.rerender(<RecordAnalysisPanel {...props} active={false}/>);
  expect(sessionStorage.getItem('fgmv:record-preparation:v1')).toBeNull();
  expect(localAnalysis.request).not.toHaveBeenCalled();
});
it('preserves the request on a preparation reload visibility event but still permits explicit cancellation',async()=>{
  vi.stubGlobal('crossOriginIsolated',false);
  const props={game,owner:'reload',active:true,onPrepare:vi.fn(()=>new Promise<boolean>(()=>{}))};
  const view=render(<RecordAnalysisPanel {...props}/>);
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'解析'}));});
  vi.mocked(isAnalysisReloadPending).mockReturnValue(true);
  Object.defineProperty(document,'hidden',{configurable:true,value:true});
  act(()=>{document.dispatchEvent(new Event('visibilitychange'));});
  expect(sessionStorage.getItem('fgmv:record-preparation:v1')).toContain('reload');
  view.rerender(<RecordAnalysisPanel {...props} active={false}/>);
  expect(sessionStorage.getItem('fgmv:record-preparation:v1')).toBeNull();
});
