import { Command } from 'commander';
import { homedir } from 'node:os';
import { sep } from 'node:path';

import { listRunningServers } from '../server/running-servers.js';
import type { RunningServer, RunningServers } from '../types/servers.js';

function startTime(iso: string): string {
  const date = new Date(iso);
  const two = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** One line per server under a header, in aligned columns; the last column runs on. */
export function formatServers(servers: RunningServer[], home: string): string {
  const rows = servers.map((server) => {
    const directory = server.context.repositoryPath ?? server.context.workingDirectory;
    const { next } = server.reviews;
    return [
      server.url,
      startTime(server.startedAt),
      String(server.presence.reviewers.connected),
      directory === home || directory.startsWith(`${home}${sep}`)
        ? `~${directory.slice(home.length)}`
        : directory,
      server.branch ?? '-',
      server.context.agentSessionName ?? '-',
      `${server.reviews.needingVerdict}/${server.reviews.total}`,
      next ? `${next.name} (${next.status})` : '-',
    ];
  });
  const table = [
    ['URL', 'STARTED', 'TABS', 'DIRECTORY', 'BRANCH', 'SESSION', 'PENDING', 'NEXT'],
    ...rows,
  ];
  const widths: number[] = [];
  for (const row of table)
    row.forEach((cell, column) => (widths[column] = Math.max(widths[column] ?? 0, cell.length)));
  return table
    .map((row) =>
      row
        .map((cell, column) =>
          column === row.length - 1 ? cell : cell.padEnd(widths[column] ?? 0),
        )
        .join('  '),
    )
    .join('\n');
}

/** Builds older than `GET /api/server` answer 404, and those that still need a token 401. */
const OLDER_BUILD_ERRORS = new Set(['HTTP 404', 'HTTP 401']);

/** One line per server that failed, except servers from older builds, which share a line. */
export function unreachableLines(unreachable: RunningServers['unreachable']): string[] {
  const counts = new Map<string, number>();
  const lines: string[] = [];
  for (const { id, error } of unreachable) {
    if (OLDER_BUILD_ERRORS.has(error)) counts.set(error, (counts.get(error) ?? 0) + 1);
    else lines.push(`Server ${id} did not answer: ${error}`);
  }
  const older = unreachable.length - lines.length;
  if (older > 0) {
    const byError = [...counts].map(([error, count]) => `${count} ${error}`).join(', ');
    lines.push(
      older === 1
        ? `1 server from an older gavel build did not answer (${byError}).`
        : `${older} servers from older gavel builds did not answer (${byError}).`,
    );
  }
  return lines;
}

export function createListCommand(): Command {
  return new Command('list')
    .description("List this machine's running gavel servers, newest first")
    .addHelpText(
      'after',
      `
TABS counts the browser tabs open on each server. PENDING counts the reviews
that need a verdict out of all of its review tabs, and NEXT names the first of
them with its status. Servers started with --no-conversation are not listed,
and servers from older gavel builds, which answer HTTP 404 or 401, are counted
on one line. Each server also shows this list at /servers, linked from its
About panel as Running gavels.
`,
    )
    .action(async () => {
      const { servers, unreachable } = await listRunningServers();
      for (const line of unreachableLines(unreachable)) console.error(line);
      if (servers.length === 0) console.error('No gavel servers answered.');
      else console.log(formatServers(servers, homedir()));
    });
}
