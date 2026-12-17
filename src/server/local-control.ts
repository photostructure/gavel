import { chmodSync, lstatSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import { connect, type Socket } from 'node:net';
import { dirname, join } from 'node:path';

import type { Express } from 'express';

const SERVER_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const WINDOWS_PIPES = '\\\\.\\pipe\\';

function socketDirectory(): string {
  // Keep below the UNIX socket path limit, including on macOS with its long TMPDIR.
  const uid = (process.getuid as () => number)();
  return join('/tmp', `gavel-${uid}-control`);
}

/** The identifier is public; access comes from the host OS's socket or pipe permissions. */
export function localControlPath(id: string): string {
  if (!SERVER_ID.test(id)) throw new Error('Invalid local control server identifier');
  if (process.platform === 'win32') return `${WINDOWS_PIPES}gavel-${id}`;
  return join(socketDirectory(), `${id}.sock`);
}

/** The IDs of the servers with a local control socket or pipe, including dead ones. */
export function localControlIds(): string[] {
  const windows = process.platform === 'win32';
  let names: string[];
  try {
    names = readdirSync(windows ? WINDOWS_PIPES : socketDirectory());
  } catch (error) {
    // No server has run since /tmp was last cleared.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  const pattern = windows ? /^gavel-(.*)$/ : /^(.*)\.sock$/;
  return names
    .map((name) => pattern.exec(name)?.[1])
    .filter((id): id is string => id !== undefined && SERVER_ID.test(id));
}

export async function startLocalControl(
  app: Express,
  id: string,
  connections: WeakSet<Socket>,
): Promise<Server> {
  const path = localControlPath(id);
  if (process.platform !== 'win32') {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    await removeDeadSockets(dirname(path));
  }
  const server = createServer(app);
  server.on('connection', (socket) => connections.add(socket));
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(path, () => {
        server.removeListener('error', reject);
        resolve();
      });
    });
    if (process.platform !== 'win32') chmodSync(path, 0o600);
  } catch (error) {
    server.close();
    server.closeAllConnections();
    throw error;
  }
  return server;
}

// A server binds its socket file before it listens; one this new may be in between.
const DEAD_SOCKET_MIN_AGE_MS = 10_000;

/**
 * Removes the sockets that servers killed outright left behind: a server that shuts down removes
 * its own. Only a socket that refuses connections has no server; a full backlog fails otherwise.
 * Windows pipes close with their process.
 */
export async function removeDeadSockets(directory: string): Promise<void> {
  const now = Date.now();
  await Promise.all(
    readdirSync(directory).map(async (name) => {
      const path = join(directory, name);
      // Another server starting at the same time may remove it first.
      const stat = lstatSync(path, { throwIfNoEntry: false });
      if (!stat?.isSocket() || now - stat.mtimeMs < DEAD_SOCKET_MIN_AGE_MS) return;
      if (await refusesConnections(path)) rmSync(path, { force: true });
    }),
  );
}

function refusesConnections(path: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect(path);
    socket.once('connect', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', (error: NodeJS.ErrnoException) => resolve(error.code === 'ECONNREFUSED'));
  });
}

/**
 * Request over the local control socket, never over TCP or a reverse proxy: a POST of the JSON
 * `body`, or a GET without one.
 */
export function localControlFetch(
  id: string,
  path: string,
  body: string | undefined,
  signal: AbortSignal,
): Promise<Response> {
  return new Promise((resolve, reject) => {
    const outgoing = request(
      {
        socketPath: localControlPath(id),
        path,
        method: body === undefined ? 'GET' : 'POST',
        agent: false,
        signal,
        headers: { 'Content-Type': 'application/json' },
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.once('error', reject);
        response.once('end', () =>
          resolve(
            new Response(Buffer.concat(chunks).toString('utf8'), {
              status: response.statusCode as number,
            }),
          ),
        );
      },
    );
    outgoing.once('error', reject);
    outgoing.end(body);
  });
}
