import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * A stub Backstage catalog the Checkstack under test reads.
 *
 * Checkstack's `backstage` GitOps provider imports a catalog by calling
 * `GET <url>/api/catalog/entities` with a bearer token, and its annotation-link
 * reporter reads the same endpoint. This serves a small, fixed catalog in the
 * shape Backstage returns it (entities with computed `relations`), so the
 * import runs for real without a Backstage app in CI.
 */

export const FIXTURE_TOKEN = 'contract-suite-catalog-token';

export interface FixtureEntity {
  apiVersion: string;
  kind: string;
  metadata: {
    name: string;
    namespace: string;
    title?: string;
    description?: string;
    annotations?: Record<string, string>;
  };
  spec?: Record<string, unknown>;
  relations?: Array<{ type: string; targetRef: string }>;
}

const entity = ({
  kind,
  name,
  title,
  annotations,
  spec,
  relations,
}: {
  kind: string;
  name: string;
  title?: string;
  annotations?: Record<string, string>;
  spec?: Record<string, unknown>;
  relations?: FixtureEntity['relations'];
}): FixtureEntity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: {
    name,
    namespace: 'default',
    ...(title ? { title } : {}),
    ...(annotations ? { annotations } : {}),
  },
  ...(spec ? { spec } : {}),
  ...(relations ? { relations } : {}),
});

/** The fixture catalog; `linkedSystemId` is the Checkstack system `checkout-api` is annotated with. */
export function fixtureEntities({
  linkedSystemId,
}: {
  linkedSystemId: string;
}): FixtureEntity[] {
  return [
    entity({
      kind: 'Group',
      name: 'team-payments',
      title: 'Payments',
      spec: { type: 'team' },
      relations: [{ type: 'hasMember', targetRef: 'user:default/alice' }],
    }),
    entity({
      kind: 'User',
      name: 'alice',
      annotations: { 'contract.test/directory-key': 'alice-key' },
      spec: { memberOf: ['team-payments'] },
    }),
    // Linked by annotation to an existing Checkstack system.
    entity({
      kind: 'Component',
      name: 'checkout-api',
      annotations: { 'checkstack.dev/system-id': linkedSystemId },
      spec: { type: 'service', lifecycle: 'production', owner: 'team-payments' },
    }),
    // Imported: Checkstack creates and owns a system for it.
    entity({
      kind: 'Component',
      name: 'ledger-service',
      title: 'Ledger service',
      annotations: { 'checkstack.dev/import': 'true' },
      spec: { type: 'service', lifecycle: 'production', owner: 'team-payments' },
    }),
  ];
}

export interface FixtureCatalog {
  /** The URL the Checkstack under test reads (host alias, not loopback). */
  url: string;
  close: () => Promise<void>;
}

/** Serve the fixture catalog on all interfaces. */
export async function startFixtureCatalog({
  entities,
  host,
  port,
}: {
  entities: FixtureEntity[];
  /** The host name the Checkstack under test reaches this machine by. */
  host: string;
  port: number;
}): Promise<FixtureCatalog> {
  const server: Server = createServer((request, response) => {
    const authorized =
      request.headers.authorization === `Bearer ${FIXTURE_TOKEN}`;
    if (!authorized) {
      response.writeHead(401).end();
      return;
    }
    if (request.url?.startsWith('/api/catalog/entities')) {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify(entities));
      return;
    }
    response.writeHead(404).end();
  });
  await new Promise<void>(resolve => server.listen(port, '0.0.0.0', resolve));
  const { port: boundPort } = server.address() as AddressInfo;
  return {
    url: `http://${host}:${boundPort}`,
    close: () => new Promise<void>(resolve => server.close(() => resolve())),
  };
}
