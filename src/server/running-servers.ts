import type { DiffSelection } from '../types/diff.js';
import type { ReviewsSummary, RunningServer, RunningServers } from '../types/servers.js';
import { reviewLabel, reviewQuery } from '../utils/diffSelection.js';
import { approvalOutdated, needsVerdict, type VerdictState } from '../utils/reviewTabs.js';

import { localControlFetch, localControlIds } from './local-control.js';

/** Asks every server with a local control socket to describe itself; dead sockets are skipped. */
export async function listRunningServers(): Promise<Omit<RunningServers, 'self'>> {
  const answers = await Promise.all(
    localControlIds().map(async (id) => {
      try {
        const response = await localControlFetch(
          id,
          '/api/server',
          undefined,
          AbortSignal.timeout(2000),
        );
        if (!response.ok) return { id, error: `HTTP ${response.status}` };
        return (await response.json()) as RunningServer;
      } catch (error) {
        // A killed server's socket, which the next server to start removes, or one just removed.
        const code = (error as NodeJS.ErrnoException).code;
        if (code === 'ECONNREFUSED' || code === 'ENOENT') return undefined;
        return { id, error: (error as Error).message };
      }
    }),
  );
  const servers: RunningServer[] = [];
  const unreachable: RunningServers['unreachable'] = [];
  for (const answer of answers) {
    if (answer === undefined) continue;
    if ('error' in answer) unreachable.push(answer);
    else servers.push(answer);
  }
  servers.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return { servers, unreachable };
}

/**
 * Counts a server's review tabs and names the first that asks for a verdict, with the status its
 * tab shows; `url` is the server's own.
 */
export function summarizeReviews(
  tabs: (VerdictState & { selection: DiffSelection })[],
  url: string,
  takesVerdicts: boolean,
): ReviewsSummary {
  const pending = takesVerdicts ? tabs.filter(needsVerdict) : [];
  const [first] = pending;
  return {
    total: tabs.length,
    needingVerdict: pending.length,
    ...(first
      ? {
          next: {
            name: reviewLabel(first.selection),
            href: `${url}/?${reviewQuery(first.selection)}`,
            // ReviewQueueBar's approvalLabel names the same states on the tab.
            status: approvalOutdated(first.approval)
              ? `Approved v${first.approval.approvedVersion}, needs v${first.approval.captureVersion}`
              : 'Needs a verdict',
          },
        }
      : {}),
  };
}
