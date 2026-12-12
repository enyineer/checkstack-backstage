import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { expect, test } from '@playwright/test';

/**
 * Screenshot every element and every widget surface of the Checkstack plugin in
 * light and dark, into SHOTS_DIR. The page is a real render of the real
 * components (the same ones the plugin ships) against mock Checkstack data, so
 * the screenshots are a regression check as well as a visual record: the spec
 * asserts that every shot rendered, that the page raised no error and that the
 * denied state renders nothing.
 */
const shotsDir = process.env.SHOTS_DIR;
const indexPath = pathToFileURL(join(__dirname, 'out', 'index.html')).toString();

test('every element and every surface, light and dark', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));

  await page.goto(indexPath);

  const shots = page.locator('[data-shot]');
  await expect(shots.first()).toBeVisible();
  const count = await shots.count();
  expect(count).toBeGreaterThanOrEqual(20);

  if (shotsDir) {
    mkdirSync(shotsDir, { recursive: true });
  }

  const written: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const element = shots.nth(index);
    const name = await element.getAttribute('data-shot');
    expect(name).toBeTruthy();
    await element.scrollIntoViewIfNeeded();
    await expect(element).toBeVisible();
    if (shotsDir && name) {
      await element.screenshot({ path: join(shotsDir, `${name}.png`) });
      written.push(name);
    }
  }

  // Every surface has a light and a dark shot.
  const names = await shots.evaluateAll(nodes =>
    nodes.map(node => node.getAttribute('data-shot') ?? ''),
  );
  const surfaces = new Set(names.map(name => name.replace(/-light$|-dark$/, '')));
  for (const surface of surfaces) {
    expect(names).toContain(`${surface}-light`);
    expect(names).toContain(`${surface}-dark`);
  }

  // The denied state renders nothing at all.
  const denied = page.locator('[data-shot="states-light"] .deniedNote > div');
  await expect(denied).toHaveCount(0);

  expect(pageErrors).toEqual([]);
  if (shotsDir) {
    expect(written.length).toBe(count);
  }
});
