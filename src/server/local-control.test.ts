import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, utimesSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { localControlPath, removeDeadSockets } from './local-control.js';

vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:os')>()),
  userInfo: () => {
    throw new Error('uv_os_get_passwd returned ENOENT');
  },
}));

describe('local control addresses', () => {
  // Ground truth: unshare -U --map-user=54321 node -e "console.log(process.getuid()); require('node:os').userInfo()"
  it.skipIf(process.platform === 'win32')('works for a numeric UID with no passwd entry', () => {
    const id = '12345678-1234-1234-1234-123456789abc';
    expect(localControlPath(id)).toBe(`/tmp/gavel-${process.getuid!()}-control/${id}.sock`);
  });
});

/** Leaves a socket at `path` the way a server killed outright does. */
async function leaveDeadSocket(path: string): Promise<void> {
  const child = spawn(
    process.execPath,
    [
      '-e',
      "require('node:net').createServer().listen(process.argv[1], () => console.log('up'))",
      path,
    ],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  );
  await new Promise<void>((resolve) => child.stdout.once('data', () => resolve()));
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.kill('SIGKILL');
  await exited;
}

describe('removeDeadSockets', () => {
  it.skipIf(process.platform === 'win32')(
    'removes sockets that refuse connections, and keeps live and new ones',
    async () => {
      // Under /tmp, as the real directory is: macOS's TMPDIR passes the socket path limit.
      const directory = mkdtempSync('/tmp/gavel-control-test-');
      const live = createServer();
      try {
        const [dead, young, listening] = [0, 1, 2].map(() =>
          join(directory, `${randomUUID()}.sock`),
        ) as [string, string, string];
        await leaveDeadSocket(dead);
        await leaveDeadSocket(young);
        await new Promise<void>((resolve) => live.listen(listening, resolve));
        const old = new Date(Date.now() - 60_000);
        utimesSync(dead, old, old);
        utimesSync(listening, old, old);

        await removeDeadSockets(directory);

        expect(existsSync(dead)).toBe(false);
        expect(existsSync(young)).toBe(true);
        expect(existsSync(listening)).toBe(true);
      } finally {
        await new Promise((resolve) => live.close(resolve));
        rmSync(directory, { recursive: true, force: true });
      }
    },
  );
});
