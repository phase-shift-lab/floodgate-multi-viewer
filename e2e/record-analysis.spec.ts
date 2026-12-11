import {expect,test} from '@playwright/test';
import {base,count,disabledAnalysis,startStudy} from './ui';
test.describe.configure({timeout:90000});
test.beforeEach(async({page})=>{await disabledAnalysis(page);await page.goto(base);await count(page,1);});
test('real full-record analysis survives setup reload and completes the frozen record',async({page})=>{
 const chart = page.getByRole('img',{name:/先手基準の評価値推移/});
 await expect(chart).toHaveCount(0);
 let a=page.getByRole('region',{name:'全棋譜解析'});const rows=await a.locator('.move-list button').count();await page.getByLabel('全棋譜の解析時間').selectOption('1');await page.locator('.workspace-analysis-controls').getByRole('button',{name:'解析',exact:true}).click();a=page.getByRole('region',{name:'全棋譜解析'});await expect(a.getByRole('status',{name:'全棋譜解析の状態'})).toContainText('全棋譜の解析完了',{timeout:65000});await expect(a.getByRole('progressbar')).toHaveAttribute('value',String(rows));await a.locator('.move-list button').nth(1).click();await expect(page.locator('.shogi-board')).toHaveAttribute('aria-label','将棋盤 1手目');await expect(a.locator('.record-result-list b').nth(1)).not.toHaveText('—');await a.locator('.inline-record-pv summary').click();await expect(a.locator('.inline-record-pv li').first()).toContainText('第1候補');
 const chartSlot = page.locator('.board-chart-slot');
 await expect(chartSlot.getByRole('img')).toHaveAccessibleName(/現在 1手/);
 await page.getByRole('button',{name:'1手戻る',exact:true}).click();
 await expect(chartSlot.getByRole('img')).toHaveAccessibleName(/現在 0手/);
 await expect(a.getByRole('img',{name:/先手基準の評価値推移/})).toHaveCount(0);
 const controls = page.locator('.integrated-controls');
 for (const viewport of [{width:1440,height:900},{width:390,height:844}]) {
   await page.setViewportSize(viewport);
   await expect.poll(async()=>{
     const [boardBox, controlsBox, chartBox] = await Promise.all([
       page.locator('.board-stack').boundingBox(), controls.boundingBox(), chart.boundingBox(),
     ]);
     return Boolean(boardBox && controlsBox && chartBox &&
       boardBox.y + boardBox.height <= controlsBox.y &&
       controlsBox.y + controlsBox.height <= chartBox.y &&
       chartBox.y + chartBox.height <= viewport.height &&
       chartBox.height >= 56 && chartBox.height <= 72);
   }).toBe(true);
 }
});
test('selecting another panel stops a run and resume retains completed positions',async({page})=>{
 await count(page,2);await page.locator('.workspace-analysis-controls').getByRole('button',{name:'解析',exact:true}).click();const first=page.locator('.unified-panel').first();await expect(first.getByRole('progressbar')).not.toHaveAttribute('value','0',{timeout:45000});await page.locator('.unified-panel').nth(1).locator('.board-player').first().click();await expect(first.getByRole('status',{name:'全棋譜解析の状態'})).toContainText('停止中');const done=await first.getByRole('progressbar').getAttribute('value');await first.locator('.board-player').first().click();await page.locator('.workspace-analysis-controls').getByRole('button',{name:'再開',exact:true}).click();await expect(first.getByRole('status',{name:'全棋譜解析の状態'})).toContainText('全棋譜の解析完了',{timeout:65000});expect(Number(await first.getByRole('progressbar').getAttribute('value'))).toBeGreaterThan(Number(done));
 await expect(first.locator('.workspace-record').getByRole('img',{name:/先手基準の評価値推移/})).toBeVisible();
 await expect(first.locator('.board-chart-slot').getByRole('img')).toHaveCount(0);
});
test('study source analysis recovers without switching to its variation',async({page})=>{
 const p=await startStudy(page);await p.getByRole('button',{name:'1手進む',exact:true}).click();await p.getByLabel('解析・出力の手順').selectOption('source');await page.locator('.workspace-analysis-controls').getByRole('button',{name:'解析',exact:true}).click();await expect(page.locator('.is-studying').getByRole('status',{name:'全棋譜解析の状態'})).toContainText('全棋譜の解析完了',{timeout:65000});await expect(page.locator('.is-studying').getByLabel('解析・出力の手順')).toHaveValue('source');
 await expect(page.locator('.is-studying .board-chart-slot').getByRole('img')).toHaveAccessibleName('先手基準の評価値推移。勝率ではありません。');
});
