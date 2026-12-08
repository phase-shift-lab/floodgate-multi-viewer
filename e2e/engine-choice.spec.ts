import { expect, test } from '@playwright/test';
import { base } from './ui';

test.use({viewport:{width:393,height:852}});

test('mini engine loads its own wasm and evaluation and produces a real evaluation', async ({ page }) => {
  const requested: string[] = [];
  page.on('request', (request) => { const url = request.url(); if (/\/engine\/.+\.(wasm|bin|js)$/.test(url)) requested.push(new URL(url).pathname); });
  await page.addInitScript(() => localStorage.setItem('fgmv:engine:v1', 'mini'));
  await page.goto(base);
  const panel = page.locator('.unified-panel');
  const started = Date.now();
  await expect(panel.locator('.evaluation-status')).toHaveText('解析完了', { timeout: 60000 });
  console.log(`mini first analysis done in ${Date.now() - started} ms`);
  await expect(panel.locator('.evaluation-number')).not.toHaveText('—');
  await expect(panel.locator('.analysis-error')).toHaveCount(0);
  expect(requested.some((path) => path.endsWith('/engine/mini/yaneuraou.wasm'))).toBe(true);
  expect(requested.some((path) => path.endsWith('/engine/mini/nn.bin'))).toBe(true);
  expect(requested.some((path) => path.endsWith('/engine/nn.bin'))).toBe(false);
  await expect(page.getByLabel('解析エンジン')).toHaveValue('mini');
});

test('switching the engine from the settings menu restarts analysis on micro', async ({ page }) => {
  test.setTimeout(120000);
  await page.addInitScript(() => { if (!sessionStorage.getItem('engine-seeded')) { sessionStorage.setItem('engine-seeded', '1'); localStorage.setItem('fgmv:engine:v1', 'mini'); } });
  await page.goto(base);
  const panel = page.locator('.unified-panel');
  await expect(panel.locator('.evaluation-status')).toHaveText('解析完了', { timeout: 60000 });
  const microLoaded = page.waitForRequest((request) => /\/engine\/yaneuraou\.wasm$/.test(request.url()), { timeout: 30000 });
  const menu = page.getByRole('button', { name: '表示と設定' });
  if (await menu.isVisible()) await menu.click();
  await page.getByLabel('解析エンジン').selectOption('micro');
  if (await menu.isVisible() && await menu.getAttribute('aria-expanded') === 'true') await menu.click();
  await panel.getByRole('button', { name: '1手戻る' }).click();
  await microLoaded;
  await expect(panel.locator('.evaluation-status')).toHaveText('解析完了', { timeout: 60000 });
  await expect(panel.locator('.evaluation-number')).not.toHaveText('—');
  expect(await page.evaluate(() => localStorage.getItem('fgmv:engine:v1'))).toBe('micro');
});

test('settings menu closes by outside click, the close button and Escape', async ({ page }) => {
  await page.goto(base);
  const toggle = page.getByRole('button', { name: '表示と設定' });
  const menu = page.locator('#header-menu');
  await toggle.click();
  await expect(menu).toHaveClass(/is-open/);
  await menu.getByLabel('解析エンジン').click();
  await expect(menu).toHaveClass(/is-open/);
  await page.locator('main').click({ position: { x: 5, y: 5 }, force: true });
  await expect(menu).not.toHaveClass(/is-open/);
  await toggle.click();
  await menu.getByRole('button', { name: '✕ 閉じる' }).click();
  await expect(menu).not.toHaveClass(/is-open/);
  await toggle.click();
  await page.keyboard.press('Escape');
  await expect(menu).not.toHaveClass(/is-open/);
});
