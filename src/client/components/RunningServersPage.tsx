import { GitBranch } from 'lucide-react';
import { useEffect, useState } from 'react';

import type { RunningServer, RunningServers } from '../../types/servers';

import { Logo } from './Logo';

function ServerRow({ server, self }: { server: RunningServer; self: boolean }) {
  const { context, presence, reviews } = server;
  const tabs = presence.reviewers.connected;
  const { next } = reviews;
  const more = reviews.needingVerdict - 1;
  return (
    // The server link's ::after covers the card, so a click anywhere but a review opens the server.
    <li className="relative rounded-md border border-github-border bg-github-bg-secondary p-4 hover:border-github-accent">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <a
          href={server.url}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-github-accent-text after:absolute after:inset-0 after:rounded-md hover:underline"
        >
          {context.repositoryName ?? 'Patch from stdin'}
        </a>
        {server.branch && (
          <span className="inline-flex items-center gap-1 font-mono text-xs text-github-text-primary">
            <GitBranch size={12} aria-hidden="true" />
            {server.branch}
          </span>
        )}
        {self && (
          <span className="rounded border border-github-border px-1.5 text-xs ui-label">
            This server
          </span>
        )}
        <span className="ml-auto text-xs ui-label">
          {tabs === 1 ? '1 tab open' : `${tabs} tabs open`}
        </span>
      </div>
      {context.agentSessionName && <p className="mt-1 text-sm">{context.agentSessionName}</p>}
      <p className="mt-1 break-all text-xs ui-label">
        <span className="font-mono">{context.repositoryPath ?? context.workingDirectory}</span>
        {` · started ${new Date(server.startedAt).toLocaleString()} · ${server.url}`}
      </p>
      {reviews.total > 0 && (
        <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs ui-label">
          {next ? (
            <>
              <a
                href={next.href}
                target="_blank"
                rel="noopener noreferrer"
                className="relative inline-flex items-baseline gap-2 rounded border border-github-border px-2 py-1 text-sm text-github-text-primary hover:bg-github-bg-tertiary"
              >
                <span className="font-mono">{next.name}</span>
                <span className="text-xs ui-label">{next.status}</span>
              </a>
              {more > 0 && (
                <span>{`and ${more} more ${more === 1 ? 'needs' : 'need'} a verdict`}</span>
              )}
              <span>{`· ${reviews.total} ${reviews.total === 1 ? 'review' : 'reviews'}`}</span>
            </>
          ) : (
            <span>
              {`${reviews.total} ${reviews.total === 1 ? 'review' : 'reviews'}, none ${reviews.total === 1 ? 'needs' : 'need'} a verdict`}
            </span>
          )}
        </p>
      )}
    </li>
  );
}

/** Every gavel server on this machine, served by each of them at /servers. */
export function RunningServersPage() {
  const [listing, setListing] = useState<RunningServers>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    document.title = 'gavel - Running servers';
    void (async () => {
      try {
        const response = await fetch('/api/servers', { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        setListing((await response.json()) as RunningServers);
      } catch (failure) {
        setError((failure as Error).message);
      }
    })();
  }, []);
  const hostname = listing?.servers[0]?.context.hostname;
  return (
    <main className="mx-auto max-w-5xl p-6 text-github-text-primary">
      <header className="mb-5 flex items-center gap-3">
        <a href="/" aria-label="Back to this server's review">
          <Logo style={{ height: '24px', color: 'var(--color-github-text-primary)' }} />
        </a>
        <h1 className="text-lg ui-heading">
          {hostname ? `Running gavels on ${hostname}` : 'Running gavels'}
        </h1>
      </header>
      {error !== undefined ? (
        <p role="alert" className="text-sm text-github-danger-text">
          {`Couldn't list the servers: ${error}`}
        </p>
      ) : !listing ? (
        <p className="text-sm ui-label">Asking each server…</p>
      ) : (
        <>
          {listing.servers.length === 0 ? (
            <p className="text-sm ui-label">No gavel servers answered.</p>
          ) : (
            <ul aria-label="Servers" className="space-y-3">
              {listing.servers.map((server) => (
                <ServerRow key={server.id} server={server} self={server.id === listing.self} />
              ))}
            </ul>
          )}
          {listing.unreachable.length > 0 && (
            <details className="mt-5 text-xs ui-label">
              <summary className="cursor-pointer">
                {`${listing.unreachable.length} ${listing.unreachable.length === 1 ? 'server' : 'servers'} did not answer`}
              </summary>
              <p className="mt-2">
                Servers from gavel builds older than this list answer HTTP 404 or 401.
              </p>
              <ul className="mt-2 space-y-1 font-mono">
                {listing.unreachable.map(({ id, error: reason }) => (
                  <li key={id}>{`${id}: ${reason}`}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </main>
  );
}
