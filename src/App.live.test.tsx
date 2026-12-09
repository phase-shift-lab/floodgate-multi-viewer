import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import App from './App';
import {fixtureGames,fixtureSummaries} from './data/fixtures';
import {loadCatalog,loadDay,loadGame,type GameResult} from './data/client';
import {DEFAULT_ARCHIVE_FILTERS,saveArchiveFilters} from './data/preferences';

vi.mock('./data/client',async importOriginal=>({...await importOriginal<typeof import('./data/client')>(),STATIC_MODE:false,
  loadCatalog:vi.fn(),loadDay:vi.fn(),loadGame:vi.fn(),heartbeatStats:vi.fn().mockResolvedValue(undefined),recordPageView:vi.fn().mockResolvedValue(undefined)}));

beforeEach(()=>{
  vi.useFakeTimers();localStorage.clear();sessionStorage.clear();
  history.replaceState(null,'','/');
  localStorage.setItem('fgmv:analysis:v1',JSON.stringify({disabled:true}));
  localStorage.setItem('fgmv:settings:migrated:auto-switch-finished-default-on','1');
});
afterEach(()=>{cleanup();vi.useRealTimers();vi.clearAllMocks();vi.unstubAllEnvs();});

it('opens a shared past game absent from today at the requested move and orientation',async()=>{
 const id='wdoor+floodgate-900-0+PastAlpha+PastBeta+20261101000000';
 history.replaceState(null,'','/?game='+encodeURIComponent(id)+'&view=archive&ply=2&boards=1&orientation=white');
 vi.mocked(loadCatalog).mockResolvedValue({games:[fixtureSummaries[1]],fixture:false,stale:false,fetchedAt:new Date()});
 vi.mocked(loadGame).mockImplementation(async summary=>({game:{...fixtureGames[0],...summary,live:false},fixture:false,stale:false,fetchedAt:new Date()}));
 await act(async()=>{render(<App/>);});
 expect(document.querySelector('.archive-search')).toBeNull();
 expect(screen.getByRole('button',{name:'対局を選ぶ'})).toHaveTextContent('PastAlpha vs PastBeta');
 expect(screen.getByRole('grid',{name:'将棋盤 2手目'})).toBeInTheDocument();
 expect(document.querySelector('.file-labels')).toHaveTextContent('123456789');
 expect(loadGame).toHaveBeenCalledWith(expect.objectContaining({id,csaPath:id+'.csa'}),expect.any(AbortSignal),{allowFixture:false});
 await act(async()=>{await vi.advanceTimersByTimeAsync(31_000);});
 expect(screen.getByRole('grid',{name:'将棋盤 2手目'})).toBeInTheDocument();
});

it('shows a shared-record error without displaying another game or a fixture',async()=>{
 const id='wdoor+floodgate-900-0+PastAlpha+PastBeta+20261101000000';
 history.replaceState(null,'','/?game='+encodeURIComponent(id)+'&view=archive&boards=1');
 vi.mocked(loadCatalog).mockResolvedValue({games:fixtureSummaries,fixture:false,stale:false,fetchedAt:new Date()});
 vi.mocked(loadGame).mockResolvedValue({game:fixtureGames[0],fixture:true,stale:true,fetchedAt:new Date()});
 await act(async()=>{render(<App/>);});
 expect(screen.getByRole('alert')).toHaveTextContent('共有された棋譜を開けませんでした');
 expect(screen.queryByRole('grid')).toBeNull();
 await act(async()=>{await vi.advanceTimersByTimeAsync(31_000);});
 expect(screen.queryByRole('grid')).toBeNull();
 fireEvent.change(screen.getByLabelText('表示局数'),{target:{value:'3'}});
 expect(screen.queryByRole('grid')).toBeNull();
 fireEvent.click(screen.getAllByRole('button',{name:'過去対局'})[0]);
 fireEvent.click(document.querySelector<HTMLButtonElement>('.archive-list button')!);
 expect(screen.queryByText(/共有された棋譜を開けませんでした/)).toBeNull();
});

it('retains the resolved shared record if count changes during other initial-game checks',async()=>{
 const id='wdoor+floodgate-900-0+PastAlpha+PastBeta+20261101000000';
 history.replaceState(null,'','/?game='+encodeURIComponent(id)+'&ply=2&boards=3');
 vi.mocked(loadCatalog).mockResolvedValue({games:[{...fixtureSummaries[1],live:true,moves:0}],fixture:false,stale:false,fetchedAt:new Date()});
 vi.mocked(loadGame).mockImplementation(async summary=>summary.id===id
  ? {game:{...fixtureGames[0],...summary,live:false},fixture:false,stale:false,fetchedAt:new Date()}
  : new Promise<GameResult>(()=>{}));
 await act(async()=>{render(<App/>);});
 expect(screen.queryByRole('grid')).toBeNull();
 await act(async()=>{fireEvent.change(screen.getByLabelText('表示局数'),{target:{value:'1'}});});
 expect(screen.getByRole('button',{name:'対局を選ぶ'})).toHaveTextContent('PastAlpha vs PastBeta');
 expect(screen.getByRole('grid',{name:'将棋盤 2手目'})).toBeInTheDocument();
});

it('保存した検索条件を復元し、指定日の取得はユーザー操作まで行わない',async()=>{
  saveArchiveFilters({...DEFAULT_ARCHIVE_FILTERS,minRate:'2500',maxRate:'4000',historyDate:'2026-11-06',group:'past-group',resultFilter:'後手'});
  const past={...fixtureSummaries[0],group:'past-group',blackRate:3000,whiteRate:3500,live:false,result:'後手勝ち',startedAt:'2026-11-06T12:00:00+09:00'};
  vi.mocked(loadCatalog).mockResolvedValue({games:[fixtureSummaries[1]],fixture:false,stale:false,fetchedAt:new Date()});
  vi.mocked(loadDay).mockResolvedValue({games:[past],fixture:false,stale:false,fetchedAt:new Date()});
  vi.mocked(loadGame).mockImplementation(async summary=>({game:{...fixtureGames[0],...summary},fixture:false,stale:false,fetchedAt:new Date()}));
  await act(async()=>{render(<App/>);});
  fireEvent.click(screen.getAllByRole('button',{name:'過去対局'})[0]);
  expect(screen.getByLabelText('レート下限（両者）')).toHaveValue(2500);
  expect(screen.getByLabelText('レート上限（両者）')).toHaveValue(4000);
  expect(screen.getByLabelText('日付')).toHaveValue('2026-11-06');
  expect(screen.getByLabelText('対局グループ')).toHaveValue('past-group');
  expect(screen.getByLabelText('結果')).toHaveValue('後手');
  expect(loadDay).not.toHaveBeenCalled();
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'指定日を取得'}));});
  expect(document.querySelectorAll('.archive-list button')).toHaveLength(1);
  expect(loadDay).toHaveBeenCalledWith('2026-11-06',expect.any(AbortSignal));
});

it.each(['list','recent','menu','expanded'])('手動選択した過去対局を保持する: %s',async route=>{
  localStorage.setItem('fgmv:settings:v1',JSON.stringify({boardCount:route==='expanded'?2:1,autoSwitchFinished:true}));
  const past={...fixtureSummaries[0],black:'Archived',live:false,moves:2,result:'後手勝ち'};
  const live={...fixtureSummaries[1],black:'Current',live:true,moves:2};
  const other={...fixtureSummaries[2],black:'OtherLive',live:true,moves:2};
  localStorage.setItem('fgmv:recent:v1',JSON.stringify([past.id]));
  vi.mocked(loadCatalog).mockResolvedValue({games:[past,live,other],fixture:false,stale:false,fetchedAt:new Date()});
  vi.mocked(loadGame).mockImplementation(async summary=>({game:{...fixtureGames[0],...summary,moveList:fixtureGames[0].moveList.slice(0,2)},fixture:false,stale:false,fetchedAt:new Date()}));
  await act(async()=>{render(<App/>);});
  const selected=()=>screen.getAllByRole('button',{name:'対局を選ぶ'})[0];
  expect(selected()).not.toHaveTextContent('Archived');
  if(route==='menu') {
    fireEvent.click(selected());
    await act(async()=>{fireEvent.change(screen.getByLabelText('表示する対局'),{target:{value:past.id}});});
  }else {
    if(route==='expanded') {
      fireEvent.click(screen.getAllByRole('button',{name:'対局を選ぶ'})[1]);
      fireEvent.click(screen.getByText('その他の操作'));
      fireEvent.click(screen.getByRole('button',{name:'単局拡大'}));
      expect(screen.getAllByRole('button',{name:'対局を選ぶ'})).toHaveLength(1);
    }
    fireEvent.click(screen.getAllByRole('button',{name:'過去対局'})[0]);
    if(route==='recent')fireEvent.click(screen.getByText(/最近見た対局（/));
    const selector=route==='recent'?'.recent-games button':'.archive-list button';
    const link=[...document.querySelectorAll<HTMLButtonElement>(selector)].find(button=>button.textContent?.includes('Archived'))!;
    await act(async()=>{fireEvent.click(link);});
  }
  expect(selected()).toHaveTextContent('終局 · Archived');
  if(route==='expanded')expect(screen.getAllByRole('button',{name:'対局を選ぶ'})).toHaveLength(2);
  await act(async()=>{await vi.advanceTimersByTimeAsync(30_000);});
  expect(selected()).toHaveTextContent('終局 · Archived');
});

it('レート条件は両者に適用し、境界を含め、条件指定時だけレート不明を除外する',async()=>{
  const rates=[[2500,4000],[3000,3000],[2400,3000],[3000,4100],[3000,undefined],[undefined,3000],[undefined,undefined],[4000,2500]];
  const games=rates.map(([blackRate,whiteRate],index)=>({...fixtureSummaries[0],id:'rated-'+index,black:'Rated'+index,live:false,blackRate,whiteRate}));
  vi.mocked(loadCatalog).mockResolvedValue({games,fixture:false,stale:false,fetchedAt:new Date()});
  vi.mocked(loadGame).mockImplementation(async summary=>({game:{...fixtureGames[0],...summary},fixture:false,stale:false,fetchedAt:new Date()}));
  await act(async()=>{render(<App/>);});
  fireEvent.click(screen.getAllByRole('button',{name:'過去対局'})[0]);
  const rows=()=>[...document.querySelectorAll('.archive-list button')];
  expect(rows()).toHaveLength(8);
  fireEvent.change(screen.getByLabelText('レート下限（両者）'),{target:{value:'2500'}});
  expect(rows()).toHaveLength(4);
  fireEvent.change(screen.getByLabelText('レート上限（両者）'),{target:{value:'4000'}});
  expect(rows()).toHaveLength(3);
  for(const index of [0,1,7])expect(rows().some(row=>row.textContent?.includes('Rated'+index))).toBe(true);
  fireEvent.change(screen.getByLabelText('レート下限（両者）'),{target:{value:''}});
  expect(rows()).toHaveLength(4);
  fireEvent.change(screen.getByLabelText('レート上限（両者）'),{target:{value:''}});
  expect(rows()).toHaveLength(8);
});

it('後手勝ち検索は勝敗不明を除外し、指定日・AI名・レートと組み合わせる',async()=>{
  const summaries=['後手勝ち','先手勝ち',undefined,'後手勝ち'].map((result,index)=>({...fixtureSummaries[0],id:'archive-'+index,
    black:index===3?'Other':'Target',white:'White',live:false,result,startedAt:'2026-11-06T12:00:00+09:00',blackRate:index===3?1000:3000,whiteRate:3000}));
  const old={...summaries[0],id:'old',startedAt:'2026-11-05T12:00:00+09:00'};
  vi.mocked(loadCatalog).mockResolvedValue({games:[...summaries,old],fixture:false,stale:false,fetchedAt:new Date()});
  vi.mocked(loadDay).mockResolvedValue({games:summaries,fixture:false,stale:false,fetchedAt:new Date()});
  vi.mocked(loadGame).mockImplementation(async summary=>({game:{...fixtureGames[0],...summary},fixture:false,stale:false,fetchedAt:new Date()}));
  await act(async()=>{render(<App/>);});
  fireEvent.click(screen.getAllByRole('button',{name:'過去対局'})[0]);
  fireEvent.click(screen.getByRole('button',{name:'後手勝ちを探す'}));
  const rows=()=>document.querySelectorAll('.archive-list button');
  expect(rows()).toHaveLength(3);
  fireEvent.change(screen.getByLabelText('日付'),{target:{value:'2026-11-06'}});
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'指定日を取得'}));});
  expect(rows()).toHaveLength(2);
  expect(screen.getByText(/検索対象：2026-11-06の取得済み対局/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('AI名'),{target:{value:'Target'}});
  fireEvent.change(screen.getByLabelText('レート下限（両者）'),{target:{value:'2500'}});
  expect(rows()).toHaveLength(1);
  expect(rows()[0]).toHaveTextContent('Target');
  fireEvent.change(screen.getByLabelText('レート上限（両者）'),{target:{value:'2900'}});
  expect(rows()).toHaveLength(0);
  vi.mocked(loadDay).mockResolvedValue({games:[summaries[0]],fixture:true,stale:false,fetchedAt:new Date()});
  fireEvent.change(screen.getByLabelText('レート上限（両者）'),{target:{value:''}});
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'指定日を取得'}));});
  await act(async()=>{await vi.advanceTimersByTimeAsync(30_000);});
  expect(rows()).toHaveLength(1);
  expect(screen.getByText(/検索対象：同梱データ（指定日の実データではありません）/)).toBeInTheDocument();
});

it.each(['following','pinned','past','last','disabled'])('catalog retains CSA completion and respects %s viewing',async mode=>{
  localStorage.setItem('fgmv:settings:v1',JSON.stringify({boardCount:1,autoSwitchFinished:mode!=='disabled'}));
  const first={...fixtureSummaries[0],live:true,moves:2,blackRate:5000,whiteRate:5000};
  const next={...fixtureSummaries[1],live:true,blackRate:3000,whiteRate:3000};
  let ended=false;
  vi.mocked(loadCatalog).mockImplementation(async()=>({games:[first,next],fixture:false,stale:false,fetchedAt:new Date()}));
  vi.mocked(loadGame).mockImplementation(async summary=>({game:summary.id===first.id?
    {...fixtureGames[0],...first,live:!ended,moves:2,moveList:fixtureGames[0].moveList.slice(0,2),result:ended?'終了':undefined,endedAt:ended?'2026/11/03 12:00:01':undefined}:
    {...fixtureGames[1],...next},fixture:false,stale:false,fetchedAt:new Date()}));
  await act(async()=>{render(<App/>);});
  const label=()=>screen.getByRole('button',{name:'対局を選ぶ'});
  expect(label()).toHaveTextContent('LIVE · '+first.black+' vs '+first.white);
  if(mode==='pinned'){
    fireEvent.click(label());fireEvent.click(screen.getByText('その他の操作'));fireEvent.click(screen.getByRole('button',{name:'ピン留め'}));
  }
  if(mode==='past'||mode==='last')fireEvent.click(screen.getByRole('button',{name:'1手戻る'}));
  if(mode==='last')fireEvent.click(screen.getByRole('button',{name:'最後'}));
  ended=true;
  await act(async()=>{await vi.advanceTimersByTimeAsync(30_000);});
  if(mode==='following'||mode==='last') {
    expect(label()).toHaveTextContent('LIVE · '+next.black+' vs '+next.white);
  } else expect(label()).toHaveTextContent('終局 · '+first.black+' vs '+first.white);
});

it('does not mount an ended zero-ply game on either a cold or a warm startup',async()=>{
  localStorage.setItem('fgmv:settings:v1',JSON.stringify({boardCount:1}));
  const ended={...fixtureSummaries[0],live:true,moves:0,blackRate:5000,whiteRate:5000};
  const waiting={...fixtureSummaries[1],live:true,moves:0,blackRate:3000,whiteRate:3000};
  vi.mocked(loadCatalog).mockImplementation(async()=>({games:[ended,waiting],fixture:false,stale:false,fetchedAt:new Date()}));
  vi.mocked(loadGame).mockImplementation(async summary=>({game:{...fixtureGames[summary.id===ended.id?0:1],...summary,
    live:summary.id!==ended.id,moveList:[],moves:0,result:summary.id===ended.id?'不成立（0手終了）':undefined,
    endedAt:summary.id===ended.id?'2026/11/03 12:00:01':undefined},fixture:false,stale:false,fetchedAt:new Date()}));
  let view!:ReturnType<typeof render>;
  await act(async()=>{view=render(<App/>);});
  expect(screen.getByRole('button',{name:'対局を選ぶ'})).toHaveTextContent(waiting.black+' vs '+waiting.white);
  expect(JSON.parse(localStorage.getItem('fgmv:recent:v1')!)).not.toContain(ended.id);
  view.unmount();vi.mocked(loadGame).mockClear();
  await act(async()=>{render(<App/>);});
  expect(screen.getByRole('button',{name:'対局を選ぶ'})).toHaveTextContent(waiting.black+' vs '+waiting.white);
  expect(vi.mocked(loadGame).mock.calls.some(([summary])=>summary.id===ended.id)).toBe(false);
});

it('switches a newly confirmed finished slot immediately without another catalog poll',async()=>{
  localStorage.setItem('fgmv:settings:v1',JSON.stringify({boardCount:1}));
  const first={...fixtureSummaries[0],live:true,moves:2,blackRate:5000,whiteRate:5000};
  const next={...fixtureSummaries[1],live:true,moves:2,blackRate:3000,whiteRate:3000};
  let finish!:(value:GameResult)=>void;
  vi.mocked(loadCatalog).mockResolvedValue({games:[first,next],fixture:false,stale:false,fetchedAt:new Date()});
  vi.mocked(loadGame).mockImplementation(async summary=>summary.id===first.id?new Promise(resolve=>{finish=resolve;}):
    {game:{...fixtureGames[1],...next},fixture:false,stale:false,fetchedAt:new Date()});
  await act(async()=>{render(<App/>);});
  await act(async()=>{finish({game:{...fixtureGames[0],...first,live:false,result:'終了'},fixture:false,stale:false,fetchedAt:new Date()});});
  expect(screen.getByRole('button',{name:'対局を選ぶ'})).toHaveTextContent(next.black+' vs '+next.white);
  expect(loadCatalog).toHaveBeenCalledOnce();
});

it('keeps an explicitly shared finished zero-ply game instead of replacing it',async()=>{
  const shared={...fixtureSummaries[0],live:true,moves:0};
  history.replaceState(null,'','/?boards=1&game='+encodeURIComponent(shared.id));
  vi.mocked(loadCatalog).mockImplementation(async()=>({games:[shared,fixtureSummaries[1]],fixture:false,stale:false,fetchedAt:new Date()}));
  vi.mocked(loadGame).mockResolvedValue({game:{...fixtureGames[0],...shared,live:false,moveList:[],result:'不成立（0手終了）'},fixture:false,stale:false,fetchedAt:new Date()});
  await act(async()=>{render(<App/>);});
  await act(async()=>{await vi.advanceTimersByTimeAsync(30_000);});
  expect(screen.getByRole('button',{name:'対局を選ぶ'})).toHaveTextContent('終局 · '+shared.black+' vs '+shared.white);
});

it('過去対局はレート上位N位で両者・片方を切り替えて絞り込み、上位の後手勝ちボタンは既定20位で設定する',async()=>{
  const ranks:[number|undefined,number|undefined,string][]=[[1,5,'後手勝ち'],[3,25,'後手勝ち'],[2,4,'先手勝ち'],[30,40,'後手勝ち'],[undefined,2,'後手勝ち']];
  const games=ranks.map(([blackRank,whiteRank,result],index)=>({...fixtureSummaries[0],id:'rank-'+index,black:'Rank'+index,live:false,result,blackRank,whiteRank}));
  vi.mocked(loadCatalog).mockResolvedValue({games,fixture:false,stale:false,fetchedAt:new Date()});
  vi.mocked(loadGame).mockImplementation(async summary=>({game:{...fixtureGames[0],...summary},fixture:false,stale:false,fetchedAt:new Date()}));
  await act(async()=>{render(<App/>);});
  fireEvent.click(screen.getAllByRole('button',{name:'過去対局'})[0]);
  const names=()=>[...document.querySelectorAll('.archive-list button strong')].map(row=>row.textContent?.split(' ')[0]);
  expect(names()).toHaveLength(5);
  expect(screen.getByLabelText('対象にする順位')).toHaveValue(20);
  fireEvent.change(screen.getByLabelText('対象にする順位'),{target:{value:''}});
  fireEvent.click(screen.getByRole('button',{name:'上位の後手勝ちを探す'}));
  expect(screen.getByLabelText('対象にする順位')).toHaveValue(20);
  expect(screen.getByRole('checkbox',{name:'レート上位のみ'})).toBeChecked();
  expect(screen.getByRole('button',{name:'上位の後手勝ちを探す'})).toHaveAttribute('aria-pressed','true');
  expect(names()).toEqual(['Rank0']);
  fireEvent.change(screen.getByLabelText('上位の条件'),{target:{value:'either'}});
  expect(names().sort()).toEqual(['Rank0','Rank1','Rank4']);
  fireEvent.change(screen.getByLabelText('対象にする順位'),{target:{value:'2'}});
  expect(names().sort()).toEqual(['Rank0','Rank4']);
  expect(JSON.parse(localStorage.getItem('fgmv:rank-filter:v1')!)).toEqual({enabled:true,limit:2,scope:'either'});
  fireEvent.click(screen.getByRole('checkbox',{name:'レート上位のみ'}));
  expect(names().sort()).toEqual(['Rank0','Rank1','Rank3','Rank4']);
});

it('順位が取れないときは上位絞り込みを停止して知らせる',async()=>{
  localStorage.setItem('fgmv:rank-filter:v1',JSON.stringify({enabled:true,limit:20,scope:'both'}));
  const games=[0,1].map(index=>({...fixtureSummaries[0],id:'norank-'+index,black:'NoRank'+index,live:false,result:'後手勝ち'}));
  vi.mocked(loadCatalog).mockResolvedValue({games,fixture:false,stale:false,fetchedAt:new Date()});
  vi.mocked(loadGame).mockImplementation(async summary=>({game:{...fixtureGames[0],...summary},fixture:false,stale:false,fetchedAt:new Date()}));
  await act(async()=>{render(<App/>);});
  fireEvent.click(screen.getAllByRole('button',{name:'過去対局'})[0]);
  expect(document.querySelectorAll('.archive-list button')).toHaveLength(2);
  expect(screen.getByText(/レート表の順位を取得できないため、上位20位の絞り込みは停止中です/)).toBeInTheDocument();
});

it('ライブで上位のみを有効にすると、条件外の自動選択盤を上位同士の対局へ入れ替える',async()=>{
  localStorage.setItem('fgmv:settings:v1',JSON.stringify({boardCount:1}));
  const low={...fixtureSummaries[0],id:'live-low',black:'LowA',white:'LowB',live:true,moves:5,blackRate:4500,whiteRate:4500,blackRank:30,whiteRank:31};
  const top={...fixtureSummaries[1],id:'live-top',black:'TopA',white:'TopB',live:true,moves:5,blackRate:4000,whiteRate:4000,blackRank:1,whiteRank:2};
  vi.mocked(loadCatalog).mockResolvedValue({games:[low,top],fixture:false,stale:false,fetchedAt:new Date()});
  vi.mocked(loadGame).mockImplementation(async summary=>({game:{...fixtureGames[0],...summary},fixture:false,stale:false,fetchedAt:new Date()}));
  await act(async()=>{render(<App/>);});
  expect(screen.getByRole('button',{name:'対局を選ぶ'})).toHaveTextContent('LowA vs LowB');
  await act(async()=>{fireEvent.click(screen.getByRole('checkbox',{name:'レート上位のみ'}));});
  expect(screen.getByRole('button',{name:'対局を選ぶ'})).toHaveTextContent('TopA vs TopB');
});

it('後手勝ちを探すはレート上位のチェックを外して選択状態になる',async()=>{
  localStorage.setItem('fgmv:rank-filter:v1',JSON.stringify({enabled:true,limit:20,scope:'both'}));
  const games=[{...fixtureSummaries[0],id:'w-top',black:'TopB',live:false,result:'後手勝ち',blackRank:1,whiteRank:2},{...fixtureSummaries[0],id:'w-low',black:'LowB',live:false,result:'後手勝ち',blackRank:50,whiteRank:60}];
  vi.mocked(loadCatalog).mockResolvedValue({games,fixture:false,stale:false,fetchedAt:new Date()});
  vi.mocked(loadGame).mockImplementation(async summary=>({game:{...fixtureGames[0],...summary},fixture:false,stale:false,fetchedAt:new Date()}));
  await act(async()=>{render(<App/>);});
  fireEvent.click(screen.getAllByRole('button',{name:'過去対局'})[0]);
  expect(document.querySelectorAll('.archive-list button')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button',{name:'後手勝ちを探す'}));
  expect(screen.getByRole('checkbox',{name:'レート上位のみ'})).not.toBeChecked();
  expect(screen.getByRole('button',{name:'後手勝ちを探す'})).toHaveAttribute('aria-pressed','true');
  expect(screen.getByRole('button',{name:'上位の後手勝ちを探す'})).toHaveAttribute('aria-pressed','false');
  expect(document.querySelectorAll('.archive-list button')).toHaveLength(2);
});

it.each(['live','title'])('過去対局の閲覧中に%sボタンで最新の注目ライブへ戻る',async trigger=>{
  localStorage.setItem('fgmv:settings:v1',JSON.stringify({boardCount:1,autoSwitchFinished:true}));
  const past={...fixtureSummaries[0],id:'past-game',black:'Archived',white:'OldWhite',live:false,moves:2,result:'後手勝ち'};
  const live={...fixtureSummaries[1],id:'live-game',black:'CurrentLive',white:'LiveWhite',live:true,moves:2};
  vi.mocked(loadCatalog).mockResolvedValue({games:[past,live],fixture:false,stale:false,fetchedAt:new Date()});
  vi.mocked(loadGame).mockImplementation(async summary=>({game:{...fixtureGames[0],...summary,moveList:fixtureGames[0].moveList.slice(0,2)},fixture:false,stale:false,fetchedAt:new Date()}));
  await act(async()=>{render(<App/>);});
  fireEvent.click(screen.getAllByRole('button',{name:'過去対局'})[0]);
  const pastButton=[...document.querySelectorAll<HTMLButtonElement>('.archive-list button')].find(button=>button.textContent?.includes('Archived'))!;
  await act(async()=>{fireEvent.click(pastButton);});
  expect(screen.getByRole('button',{name:'対局を選ぶ'})).toHaveTextContent('終局 · Archived');
  const callsBefore=vi.mocked(loadCatalog).mock.calls.length;
  const target=trigger==='live'
    ? screen.getAllByRole('button',{name:'ライブ'})[0]
    : screen.getByRole('button',{name:/Floodgate Multi Viewer/});
  await act(async()=>{fireEvent.click(target);});
  expect(screen.getByRole('button',{name:'対局を選ぶ'})).toHaveTextContent('LIVE · CurrentLive');
  expect(vi.mocked(loadCatalog).mock.calls.length).toBeGreaterThan(callsBefore);
});

it('共有URLの過去対局やピン留め・単局拡大状態からタイトル/ロゴで最新ライブへリセットする',async()=>{
  const shared={...fixtureSummaries[0],id:'wdoor+floodgate-900-0+SharedPast+WhiteA+20261101000000',black:'SharedPast',white:'WhiteA',live:false,moves:2,result:'先手勝ち'};
  const live1={...fixtureSummaries[1],id:'live-1',black:'LiveOne',white:'White1',live:true,moves:2,blackRate:4200,whiteRate:4200};
  const live2={...fixtureSummaries[2],id:'live-2',black:'LiveTwo',white:'White2',live:true,moves:2,blackRate:4000,whiteRate:4000};
  history.replaceState(null,'','/?game='+encodeURIComponent(shared.id)+'&view=archive&ply=2&boards=2');
  vi.mocked(loadCatalog).mockResolvedValue({games:[live1,live2],fixture:false,stale:false,fetchedAt:new Date()});
  vi.mocked(loadGame).mockImplementation(async summary=>({game:{...fixtureGames[0],...summary,live:summary.id!==shared.id,moveList:fixtureGames[0].moveList.slice(0,2)},fixture:false,stale:false,fetchedAt:new Date()}));
  await act(async()=>{render(<App/>);});
  expect(screen.getAllByRole('button',{name:'対局を選ぶ'})[0]).toHaveTextContent('終局 · SharedPast');
  fireEvent.click(screen.getAllByRole('button',{name:'対局を選ぶ'})[0]);
  fireEvent.click(screen.getByText('その他の操作'));
  fireEvent.click(screen.getByRole('button',{name:'単局拡大'}));
  expect(screen.getAllByRole('button',{name:'対局を選ぶ'})).toHaveLength(1);
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:/Floodgate Multi Viewer/}));});
  const panels=screen.getAllByRole('button',{name:'対局を選ぶ'});
  expect(panels).toHaveLength(2);
  expect(panels[0]).toHaveTextContent('LIVE · LiveOne');
  expect(panels[1]).toHaveTextContent('LIVE · LiveTwo');
  expect(window.location.search).not.toContain('game=');
});

it('VITE_SUPPORT_URL設定時のみ設定メニュー内に応援カードと開発を応援リンクを表示し、不正スキームは除外する',async()=>{
  vi.mocked(loadCatalog).mockResolvedValue({games:[fixtureSummaries[0]],fixture:false,stale:false,fetchedAt:new Date()});
  vi.mocked(loadGame).mockImplementation(async summary=>({game:{...fixtureGames[0],...summary},fixture:false,stale:false,fetchedAt:new Date()}));

  vi.stubEnv('VITE_SUPPORT_URL','javascript:alert(1)');
  const first=await act(async()=>render(<App/>));
  expect(screen.queryByRole('link',{name:/開発を応援/})).toBeNull();
  expect(screen.queryByText('応援よろしく！')).toBeNull();
  first.unmount();

  vi.stubEnv('VITE_SUPPORT_URL','https://buy.stripe.com/test_support');
  const second=await act(async()=>render(<App/>));
  const links=screen.getAllByRole('link',{name:/開発を応援/});
  expect(links).toHaveLength(1);
  expect(links[0]).toHaveAttribute('href','https://buy.stripe.com/test_support');
  expect(links[0]).toHaveAttribute('target','_blank');
  expect(links[0]).toHaveAttribute('rel','noopener noreferrer');
  expect(screen.getByText('応援よろしく！')).toBeInTheDocument();
  const mascot=second.container.querySelector('.header-support-mascot');
  expect(mascot).toHaveAttribute('src',expect.stringContaining('support-mascot.webp'));
});
