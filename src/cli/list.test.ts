import { afterEach, describe, expect, it, vi } from 'vitest';

import type { RunningServer } from '../types/servers.js';

import { formatServers, unreachableLines } from './list.js';

function server(overrides: Partial<RunningServer>): RunningServer {
  return {
    id: '12345678-1234-1234-1234-123456789abc',
    url: 'http://127.0.0.1:4000',
    pid: 1,
    startedAt: '2026-12-16T09:05:00.000Z',
    context: { source: 'git', workingDirectory: '/srv/repo', hostname: 'box' },
    presence: { reviewers: { connected: 0, visible: 0 }, listeners: 0 },
    reviews: { total: 0, needingVerdict: 0 },
    ...overrides,
  };
}

describe('formatServers', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('aligns one row per server and shortens paths under the home directory', () => {
    vi.stubEnv('TZ', 'UTC');
    const text = formatServers(
      [
        server({
          url: 'http://10.1.1.24:13316',
          context: {
            source: 'git',
            repositoryPath: '/home/someone/src/gavel',
            workingDirectory: '/home/someone/src/gavel/src',
            hostname: 'box',
            agentSessionName: 'List running gavels',
          },
          presence: { reviewers: { connected: 2, visible: 1 }, listeners: 0 },
          branch: 'feat/list',
          reviews: {
            total: 70,
            needingVerdict: 35,
            next: { name: 'list', href: '', status: 'Approved v1, needs v2' },
          },
        }),
        server({ startedAt: '2026-12-15T23:59:00.000Z' }),
      ],
      '/home/someone',
    );
    expect(text.split('\n')).toEqual([
      'URL                     STARTED           TABS  DIRECTORY    BRANCH     SESSION              PENDING  NEXT',
      'http://10.1.1.24:13316  2026-12-16 09:05  2     ~/src/gavel  feat/list  List running gavels  35/70    list (Approved v1, needs v2)',
      'http://127.0.0.1:4000   2026-12-15 23:59  0     /srv/repo    -          -                    0/0      -',
    ]);
  });
});

describe('unreachableLines', () => {
  it('counts servers from older builds on one line and lists any other failure', () => {
    expect(
      unreachableLines([
        { id: 'a', error: 'HTTP 404' },
        { id: 'b', error: 'HTTP 401' },
        { id: 'c', error: 'HTTP 404' },
        { id: 'd', error: 'socket hang up' },
      ]),
    ).toEqual([
      'Server d did not answer: socket hang up',
      '3 servers from older gavel builds did not answer (2 HTTP 404, 1 HTTP 401).',
    ]);
    expect(unreachableLines([{ id: 'a', error: 'HTTP 401' }])).toEqual([
      '1 server from an older gavel build did not answer (1 HTTP 401).',
    ]);
    expect(unreachableLines([])).toEqual([]);
  });
});
