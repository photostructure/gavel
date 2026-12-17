import type { ReviewContext } from './diff.js';
import type { ReviewPresenceSnapshot } from './presence.js';

/** A gavel server as its `GET /api/server` describes it. */
export interface RunningServer {
  id: string;
  url: string;
  pid: number;
  startedAt: string;
  context: ReviewContext;
  presence: ReviewPresenceSnapshot;
  /**
   * The checked-out branch of the reviewed worktree; absent on a detached HEAD, for a patch from
   * stdin, and when Git cannot read it.
   */
  branch?: string;
  reviews: ReviewsSummary;
}

/** A server's review tabs, summarized: a server can hold dozens. */
export interface ReviewsSummary {
  /** Every review tab: each named review, and each unnamed one with a proposed commit message. */
  total: number;
  /** The tabs that ask for a verdict; none on a --no-lgtm server. */
  needingVerdict: number;
  /** The first of those, in the order of the page's tabs, with its tab's status. */
  next?: { name: string; href: string; status: string };
}

/** The gavel servers on this machine, newest first, as `GET /api/servers` lists them. */
export interface RunningServers {
  /** The answering server's ID; it is not in `servers` when it runs with --no-conversation. */
  self: string;
  servers: RunningServer[];
  /** Servers that accepted a connection but did not describe themselves. */
  unreachable: { id: string; error: string }[];
}
