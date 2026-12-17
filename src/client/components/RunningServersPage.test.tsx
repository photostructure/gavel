import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { RunningServer, RunningServers } from '../../types/servers';

import { RunningServersPage } from './RunningServersPage';

afterEach(() => vi.mocked(global.fetch).mockReset());

const server: RunningServer = {
  id: '11111111-1111-1111-1111-111111111111',
  url: 'http://10.1.1.24:13316',
  pid: 42,
  startedAt: '2026-12-16T09:05:00.000Z',
  context: {
    source: 'git',
    repositoryName: 'gavel',
    repositoryPath: '/srv/gavel',
    workingDirectory: '/srv/gavel',
    hostname: 'speedy',
    agentSessionName: 'List running gavels',
  },
  presence: { reviewers: { connected: 1, visible: 1 }, listeners: 0 },
  branch: 'feat/list',
  reviews: {
    total: 70,
    needingVerdict: 35,
    next: {
      name: 'running-gavels',
      href: 'http://10.1.1.24:13316/?review=running-gavels',
      status: 'Approved v1, needs v2',
    },
  },
};

function serve(listing: RunningServers) {
  vi.mocked(global.fetch).mockResolvedValue(Response.json(listing));
}

describe('RunningServersPage', () => {
  it('links each server and its next review, and marks the one serving the page', async () => {
    const other: RunningServer = {
      id: '22222222-2222-2222-2222-222222222222',
      url: 'http://127.0.0.1:4000',
      pid: 43,
      startedAt: server.startedAt,
      context: { ...server.context, repositoryName: 'photostructure' },
      presence: { reviewers: { connected: 0, visible: 0 }, listeners: 0 },
      reviews: { total: 3, needingVerdict: 0 },
    };
    serve({ self: server.id, servers: [server, other], unreachable: [] });
    render(<RunningServersPage />);

    const rows = within(await screen.findByRole('list', { name: 'Servers' })).getAllByRole(
      'listitem',
    );
    expect(screen.getByRole('heading', { name: 'Running gavels on speedy' })).toBeInTheDocument();
    expect(vi.mocked(global.fetch)).toHaveBeenCalledWith('/api/servers', { cache: 'no-store' });
    const serverLink = within(rows[0]!).getByRole('link', { name: 'gavel' });
    expect(serverLink).toHaveAttribute('href', server.url);
    expect(serverLink).toHaveAttribute('target', '_blank');
    expect(within(rows[0]!).getByText('This server')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('1 tab open')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('feat/list')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('List running gavels')).toBeInTheDocument();
    const next = within(rows[0]!).getByRole('link', {
      name: 'running-gavels Approved v1, needs v2',
    });
    expect(next).toHaveAttribute('href', 'http://10.1.1.24:13316/?review=running-gavels');
    expect(next).toHaveAttribute('target', '_blank');
    expect(within(rows[0]!).getByText('and 34 more need a verdict')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('· 70 reviews')).toBeInTheDocument();
    const otherRow = rows.find((row) => within(row).queryByText('photostructure'))!;
    expect(within(otherRow).queryByText('This server')).toBeNull();
    expect(within(otherRow).getByText('0 tabs open')).toBeInTheDocument();
    expect(within(otherRow).getAllByRole('link')).toHaveLength(1);
    expect(within(otherRow).getByText('3 reviews, none need a verdict')).toBeInTheDocument();
  });

  it('lists the servers that did not answer', async () => {
    serve({
      self: server.id,
      servers: [server],
      unreachable: [{ id: '33333333-3333-3333-3333-333333333333', error: 'HTTP 404' }],
    });
    render(<RunningServersPage />);
    expect(await screen.findByText('1 server did not answer')).toBeInTheDocument();
    expect(screen.getByText('33333333-3333-3333-3333-333333333333: HTTP 404')).toBeInTheDocument();
  });

  it('says why when the listing fails', async () => {
    vi.mocked(global.fetch).mockResolvedValue(new Response('', { status: 500 }));
    render(<RunningServersPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't list the servers: HTTP 500",
    );
  });
});
