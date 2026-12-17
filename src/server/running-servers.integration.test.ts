import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { devNull, tmpdir } from 'node:os';
import { join } from 'node:path';

import { fetch } from 'undici';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RunningServer, RunningServers } from '../types/servers.js';
import { DiffMode } from '../types/watch.js';

import { localControlPath } from './local-control.js';
import { startServer } from './server.js';

type Running = Awaited<ReturnType<typeof startServer>>;

// The real socket directory, which other servers of the developer's share: assertions look up
// this test's own servers by ID instead of counting.
describe.skipIf(process.platform === 'win32')('listing the running servers', () => {
  let root: string;
  let runtimeDir: string;
  const running: Running[] = [];
  const leftovers: string[] = [];

  function git(...args: string[]): string {
    return execFileSync(
      'git',
      [
        '-c',
        'user.name=gavel',
        '-c',
        'user.email=gavel@example.com',
        '-c',
        'commit.gpgsign=false',
        '-c',
        `core.hooksPath=${devNull}`,
        ...args,
      ],
      {
        cwd: root,
        env: { ...process.env, GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_SYSTEM: devNull },
        encoding: 'utf8',
      },
    );
  }

  async function start(commitMessage?: string): Promise<Running> {
    const server = await startServer({
      repoPath: root,
      preferredPort: 0,
      openBrowser: false,
      keepAlive: true,
      conversation: true,
      shipIt: true,
      diffMode: DiffMode.SPECIFIC,
      selection: { baseCommitish: 'HEAD', targetCommitish: 'staged' },
      ...(commitMessage ? { commitMessage } : {}),
    });
    running.push(server);
    return server;
  }

  async function id(server: Running): Promise<string> {
    const response = await fetch(new URL('/api/local-control', server.url));
    return ((await response.json()) as { id: string }).id;
  }

  beforeEach(() => {
    for (const key of Object.keys(process.env)) {
      if (key.startsWith('GIT_')) vi.stubEnv(key, undefined);
    }
    runtimeDir = mkdtempSync(join(tmpdir(), 'gavel-runtime-'));
    vi.stubEnv('XDG_RUNTIME_DIR', runtimeDir);
    root = realpathSync(mkdtempSync(join(tmpdir(), 'gavel-running-servers-')));
    git('init', '--quiet', '--initial-branch=main');
    writeFileSync(join(root, 'a.txt'), 'one\n');
    git('add', 'a.txt');
    git('commit', '--quiet', '-m', 'fixture root');
    writeFileSync(join(root, 'a.txt'), 'one changed\n');
    git('add', 'a.txt');
  });

  afterEach(async () => {
    for (const server of running.splice(0)) await server.shutdown('closed');
    for (const path of leftovers.splice(0)) rmSync(path, { force: true });
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
    rmSync(runtimeDir, { recursive: true, force: true });
  });

  it('lists every server, newest first, with the reviews that ask for a verdict', async () => {
    const older = await start('feat: older');
    // startedAt has millisecond resolution.
    await new Promise((resolve) => setTimeout(resolve, 5));
    const newer = await start();
    const [olderId, newerId] = [await id(older), await id(newer)];
    // The server names the base by the commit it resolved HEAD to.
    const base = git('rev-parse', '--short', 'HEAD').trim();

    const response = await fetch(new URL('/api/servers', older.url));
    expect(response.headers.get('cache-control')).toBe('no-store');
    const listing = (await response.json()) as RunningServers;

    expect(listing.self).toBe(olderId);
    const ids = listing.servers.map((server) => server.id);
    expect(ids.indexOf(newerId)).toBeLessThan(ids.indexOf(olderId));
    expect(listing.servers.find((server) => server.id === olderId)).toMatchObject({
      url: older.url,
      pid: process.pid,
      context: { repositoryPath: root },
      presence: { reviewers: { connected: 0 } },
      branch: 'main',
      reviews: {
        total: 1,
        needingVerdict: 1,
        next: {
          name: `${base}..staged`,
          href: `${older.url}/?base=${base}&target=staged`,
          status: 'Needs a verdict',
        },
      },
    });
    expect(listing.servers.find((server) => server.id === newerId)?.reviews).toEqual({
      total: 0,
      needingVerdict: 0,
    });

    // Each listing reads the branch again, so a checkout shows up; a detached HEAD has none.
    git('checkout', '--quiet', '--detach');
    const detached = (await (
      await fetch(new URL('/api/server', older.url))
    ).json()) as RunningServer;
    expect(detached.branch).toBeUndefined();
  });

  it('skips a dead socket and reports one that does not describe itself', async () => {
    const server = await start();
    const dead = localControlPath(randomUUID());
    leftovers.push(dead);
    const child = spawn(process.execPath, [
      '-e',
      "require('node:net').createServer().listen(process.argv[1], () => console.log('up'))",
      dead,
    ]);
    await new Promise((resolve) => child.stdout.once('data', resolve));
    const exited = new Promise((resolve) => child.once('exit', resolve));
    child.kill('SIGKILL');
    await exited;
    const strangerId = randomUUID();
    const stranger = createServer((_req, res) => res.writeHead(404).end('Not Found'));
    leftovers.push(localControlPath(strangerId));
    await new Promise<void>((resolve) => stranger.listen(localControlPath(strangerId), resolve));
    try {
      const response = await fetch(new URL('/api/servers', server.url));
      const listing = (await response.json()) as RunningServers;
      const deadId = dead.slice(dead.lastIndexOf('/') + 1, -'.sock'.length);
      expect(listing.unreachable).toContainEqual({ id: strangerId, error: 'HTTP 404' });
      expect(listing.unreachable.map((entry) => entry.id)).not.toContain(deadId);
      expect(listing.servers.map((entry) => entry.id)).not.toContain(deadId);
    } finally {
      await new Promise((resolve) => stranger.close(resolve));
    }
  });
});
