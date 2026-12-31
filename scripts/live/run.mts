/**
 * Run the live contract suite against a Checkstack release candidate.
 *
 *   yarn test:live:docker                  # newest 1.x release or rc on ghcr.io
 *   CHECKSTACK_IMAGE_TAG=1.0.0-rc.27 yarn test:live:docker   # pin a tag
 *   yarn test:live:docker --keep           # leave the stack running afterwards
 *
 * It resolves the image tag, starts Checkstack with Postgres through docker
 * compose, waits for it, runs the `*.live.test.ts` suites against it
 * (`CHECKSTACK_LIVE_URL`) and tears the stack down. To test an instance you
 * already run, skip this script and use `yarn test:live`.
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import path from 'node:path';

import { newestReleaseTag } from './resolve-image-tag.logic.mts';

const ROOT = path.join(import.meta.dirname, '..', '..');
const COMPOSE_FILE = path.join(import.meta.dirname, 'docker-compose.yml');
const IMAGE_REPOSITORY = 'enyineer/checkstack';

async function listTags(): Promise<string[]> {
  const tokenResponse = await fetch(
    `https://ghcr.io/token?service=ghcr.io&scope=repository:${IMAGE_REPOSITORY}:pull`,
  );
  const { token } = (await tokenResponse.json()) as { token: string };
  const tags: string[] = [];
  let next: string | undefined = `/v2/${IMAGE_REPOSITORY}/tags/list?n=1000`;
  while (next) {
    const response: Response = await fetch(`https://ghcr.io${next}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error(`Listing ghcr.io tags failed: HTTP ${response.status}`);
    tags.push(...((await response.json()) as { tags: string[] }).tags);
    const link: string | null = response.headers.get('link');
    next = /<([^>]+)>;\s*rel="next"/.exec(link ?? '')?.[1];
  }
  return tags;
}

async function resolveTag(): Promise<string> {
  const pinned = process.env.CHECKSTACK_IMAGE_TAG;
  if (pinned) return pinned;
  const tag = newestReleaseTag({ tags: await listTags() });
  if (!tag) throw new Error(`No release or release-candidate tag found for ghcr.io/${IMAGE_REPOSITORY}`);
  return tag;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

function compose({ args, env }: { args: string[]; env: NodeJS.ProcessEnv }): number {
  const result = spawnSync('docker', ['compose', '-f', COMPOSE_FILE, ...args], {
    stdio: 'inherit',
    env,
  });
  return result.status ?? 1;
}

async function waitForCheckstack({ baseUrl }: { baseUrl: string }): Promise<void> {
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(`${baseUrl}/api/auth/ok`)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  throw new Error(`Checkstack did not become ready at ${baseUrl}`);
}

async function main(): Promise<number> {
  const keep = process.argv.includes('--keep');
  const tag = await resolveTag();
  const port = await freePort();
  const baseUrl = `http://localhost:${port}`;
  const project = `checkstack-contract-${randomBytes(3).toString('hex')}`;
  const env = {
    ...process.env,
    COMPOSE_PROJECT_NAME: project,
    CHECKSTACK_IMAGE_TAG: tag,
    CHECKSTACK_PORT: String(port),
    CHECKSTACK_ENCRYPTION_MASTER_KEY: randomBytes(32).toString('hex'),
    CHECKSTACK_AUTH_SECRET: randomBytes(24).toString('hex'),
  };
  console.log(`Checkstack image: ghcr.io/${IMAGE_REPOSITORY}:${tag}`);
  console.log(`Checkstack URL:   ${baseUrl} (compose project ${project})`);

  try {
    // Only what is missing, so an image built on this machine works too.
    if (compose({ args: ['pull', '--policy', 'missing'], env }) !== 0) {
      throw new Error('docker compose pull failed');
    }
    if (compose({ args: ['up', '-d'], env }) !== 0) throw new Error('docker compose up failed');
    await waitForCheckstack({ baseUrl });

    const exitCode = await new Promise<number>(resolve => {
      const child = spawn(
        'yarn',
        ['test:live', '--runInBand'],
        {
          cwd: ROOT,
          stdio: 'inherit',
          env: {
            ...process.env,
            CHECKSTACK_LIVE_URL: baseUrl,
            CHECKSTACK_LIVE_IMAGE_TAG: tag,
          },
        },
      );
      child.on('exit', code => resolve(code ?? 1));
    });
    if (exitCode !== 0) {
      console.error(`\nContract suite FAILED against ghcr.io/${IMAGE_REPOSITORY}:${tag}`);
      compose({ args: ['logs', '--tail', '80', 'checkstack'], env });
    }
    return exitCode;
  } finally {
    if (keep) {
      console.log(`\nLeft running (docker compose -p ${project} down -v to remove): ${baseUrl}`);
    } else {
      compose({ args: ['down', '-v', '--remove-orphans'], env });
    }
  }
}

main().then(
  code => process.exit(code),
  error => {
    console.error(error);
    process.exit(1);
  },
);
