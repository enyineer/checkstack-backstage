import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import Ajv2020 from 'ajv/dist/2020';

import { layoutFixtures } from './fixtures/layouts';
import { WIDGET_LAYOUT_SCHEMA_RELATIVE_PATH } from './schema-hash';
import { widgetLayoutSchema } from './layout';

/**
 * The drift guard between the vendored JSON Schema and the zod mirror.
 *
 * The JSON Schema is the contract; the zod schemas are the typed view of it.
 * If the two ever disagree on a fixture (one accepts, the other rejects), the
 * host would render something Checkstack considers invalid, or refuse something
 * Checkstack allows. This test fails on any such divergence.
 */
const schema = JSON.parse(
  readFileSync(join(__dirname, WIDGET_LAYOUT_SCHEMA_RELATIVE_PATH), 'utf8'),
) as Record<string, unknown>;

const ajv = new Ajv2020({ allErrors: true, strict: false });
const validate = ajv.compile(schema);

describe('widget layout schema parity', () => {
  it.each(layoutFixtures)(
    'agrees with the vendored JSON Schema on "$name"',
    ({ value, valid, zodOnly }) => {
      const ajvAccepts: boolean = validate(value);
      const zodAccepts = widgetLayoutSchema.safeParse(value).success;
      // The JSON Schema is purely structural; refinements (URL scheme, depth)
      // are enforced by zod on the host and by Checkstack server-side, so a
      // `zodOnly` fixture is accepted by Ajv and rejected by zod.
      const expectedAjv = zodOnly ? true : valid;
      const expectedZod = zodOnly ? false : valid;
      expect(ajvAccepts).toBe(expectedAjv);
      expect(zodAccepts).toBe(expectedZod);
    },
  );

  it('covers every element type in the fixtures', () => {
    const serialized = JSON.stringify(layoutFixtures);
    for (const type of [
      'stat',
      'bigNumber',
      'badge',
      'statusDot',
      'icon',
      'text',
      'keyValue',
      'list',
      'table',
      'progress',
      'sparkline',
      'timeSeries',
      'bar',
      'heatStrip',
      'link',
      'stack',
      'row',
      'columns',
      'grid',
      'section',
      'divider',
    ]) {
      expect(serialized).toContain(`"type":"${type}"`);
    }
  });
});
