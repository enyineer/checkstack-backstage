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
  expect(count).toBeGreaterThanOrEqual(60);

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

  // Optional entity widgets: history strips, anomalies and burn show up.
  const rc12 = page.locator('[data-shot="entity-cards-rc12-light"]');
  await expect(rc12.locator('[data-testid="cs-check-history"]')).toHaveCount(2);
  await expect(rc12.locator('[data-testid="cs-anomalies"]')).toHaveCount(1);
  await expect(rc12.locator('[data-testid="cs-slo-burn"]')).toHaveCount(1);

  // The overview: every section renders in its own shape, and each outcome that
  // is not data stays distinct (an error is never an empty section; an older
  // Checkstack is a note, not an error; a viewer who may read nothing gets one
  // note instead of seven empty cards).
  const overview = (shot: string) => page.locator(`[data-shot="${shot}-light"]`);
  for (const name of ['fleetHealth', 'systems', 'problems', 'anomalies', 'incidents', 'maintenance', 'slo']) {
    await expect(overview('overview-page').locator(`[data-section="${name}"]`)).toHaveCount(1);
  }
  await expect(overview('overview-page-quiet').locator('[data-testid="cs-empty"]')).not.toHaveCount(0);
  await expect(overview('overview-page-rc11').locator('[data-testid="cs-overview-unsupported"]')).toHaveCount(1);
  await expect(overview('overview-page-rc11').locator('[data-testid="cs-error"]')).toHaveCount(0);
  await expect(overview('overview-page-needs-connect').locator('[data-testid="cs-connect"]')).toHaveCount(1);
  await expect(overview('overview-page-no-access').locator('[data-testid="cs-overview-no-access"]')).toHaveCount(1);
  await expect(overview('overview-page-no-access').locator('[data-section]')).toHaveCount(0);
  await expect(overview('overview-page-unreachable').locator('[data-testid="cs-error"]')).toHaveCount(1);
  await expect(overview('overview-page-capped').locator('[data-testid="cs-overview-truncated"]')).toHaveCount(2);
  await expect(overview('overview-section-error').locator('[data-testid="cs-error"]')).toHaveCount(2);
  await expect(overview('overview-section-error').locator('[data-testid="cs-empty"]')).toHaveCount(0);
  await expect(overview('overview-section-unsupported').locator('[data-testid="cs-unsupported"]')).toHaveCount(2);
  await expect(overview('overview-section-generic').locator('[data-testid="cs-generic"]')).toHaveCount(2);

  // The denied state renders nothing at all.
  const denied = page.locator('[data-shot="states-light"] .deniedNote > div');
  await expect(denied).toHaveCount(0);

  // The Checkstack cards: every section renders, in its own shape, and each
  // outcome that is not data stays distinct (never an empty card on a failure).
  const section = (shot: string, name: string) =>
    page.locator(`[data-shot="${shot}-light"] [data-section="${name}"]`);
  for (const name of ['health', 'problems', 'incidents', 'slo']) {
    await expect(section('entity-cards', name)).toHaveCount(1);
    await expect(section('entity-cards-error', name)).toHaveAttribute('data-state', /ready|error/);
  }
  await expect(page.locator('[data-shot="entity-cards-error-light"] [data-testid="cs-error"]').first()).toBeVisible();
  await expect(
    page.locator('[data-shot="entity-cards-not-linked-light"] [data-testid="cs-not-linked"]'),
  ).toHaveCount(2);
  await expect(
    page.locator('[data-shot="entity-cards-needs-connect-light"] [data-testid="cs-connect"]'),
  ).toHaveCount(1);
  await expect(
    page.locator('[data-shot="entity-cards-quiet-light"] [data-testid="cs-empty"]'),
  ).not.toHaveCount(0);
  await expect(
    page.locator('[data-shot="entity-cards-denied-light"] [data-section]'),
  ).toHaveCount(0);

  expect(pageErrors).toEqual([]);
  if (shotsDir) {
    expect(written.length).toBe(count);
  }
});
