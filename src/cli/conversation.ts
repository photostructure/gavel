import { type Command, InvalidArgumentError } from 'commander';

import type { ConversationSnapshot } from '../types/conversation.js';
import type { DiffSelection } from '../types/diff.js';

import { reviewLabel, reviewQuery } from '../utils/diffSelection.js';

import { serverUrl, serverFetch } from './server-url.js';

import { detectStdinSource, readStdin } from './utils.js';

function integerInRange(value: string, min: number, max: number): number {
  const number = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < min || number > max) {
    throw new InvalidArgumentError(`Expected an integer from ${min} to ${max}`);
  }
  return number;
}

async function checkResponse(response: Response): Promise<void> {
  if (response.ok) return;
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  if (body?.error) throw new Error(body.error);
  if (response.status === 404) {
    throw new Error(
      'Conversation endpoint or thread not found; start gavel with --conversation and use IDs from its events',
    );
  }
  throw new Error(`Conversation request failed (${response.status})`);
}

function reportError(error: unknown, port: number, host: string): void {
  const message =
    error instanceof TypeError && error.message.includes('fetch failed')
      ? `Cannot connect to gavel server at ${serverUrl(host, port, '/')}. Check --host and --port.`
      : error instanceof Error
        ? error.message
        : 'Conversation request failed';
  console.error(`Error: ${message}`);
  // Let buffered JSON Lines drain before exiting.
  process.exitCode = 1;
}

async function readSnapshot(host: string, port: number): Promise<ConversationSnapshot> {
  const response = await serverFetch(host, port, '/api/conversation/snapshot', {
    signal: AbortSignal.timeout(30000),
  });
  await checkResponse(response);
  return (await response.json()) as ConversationSnapshot;
}

/** Matches a review by its name, its inbox label (`base..target`), or its ID. */
function reviewNamed(name: string) {
  return ({ id, selection }: { id: string; selection: DiffSelection }) =>
    id === name || reviewLabel(selection) === name;
}

function noReviewNamed(name: string, host: string, port: number): Error {
  return new Error(
    `No review with the name, label, or ID "${name}" on the gavel server at ${serverUrl(host, port, '/')}`,
  );
}

export function addConversationCommands(comment: Command): void {
  comment
    .command('snapshot')
    .description('Recover current conversation reviews, messages, and revision state')
    .requiredOption('--port <port>', 'port of a gavel --conversation server', (value: string) =>
      integerInRange(value, 1, 65535),
    )
    .option(
      '--review <review>',
      'print only the review with this name, inbox label (base..target), or ID; fails when the server has none',
    )
    .action(async (options: { port: number; host: string; review?: string }) => {
      try {
        const snapshot = await readSnapshot(options.host, options.port);
        const name = options.review;
        if (name === undefined) {
          console.log(JSON.stringify(snapshot));
          return;
        }
        const named = reviewNamed(name);
        const reviews = snapshot.reviews.filter(named);
        if (reviews.length === 0) throw noReviewNamed(name, options.host, options.port);
        console.log(
          JSON.stringify({
            ...snapshot,
            reviews,
            ...(snapshot.deletedReviews && {
              deletedReviews: snapshot.deletedReviews.filter(named),
            }),
          }),
        );
      } catch (error) {
        reportError(error, options.port, options.host);
      }
    });

  comment
    .command('summary')
    .description("Update a review's proposed commit message and rationale; accepts JSON via stdin")
    .argument('[json]', 'JSON with commitMessage, rationale, and baseVersion')
    .requiredOption('--port <port>', 'port of a gavel --conversation server', (value: string) =>
      integerInRange(value, 1, 65535),
    )
    .requiredOption(
      '--review <review>',
      'the review to update: its name, inbox label (base..target), or ID',
    )
    .action(
      async (json: string | undefined, options: { port: number; host: string; review: string }) => {
        try {
          if (json === undefined && detectStdinSource() === 'tty') {
            throw new Error('Provide review summary JSON as an argument or via stdin');
          }
          const body: unknown = JSON.parse(json ?? (await readStdin()));
          const reviews = (await readSnapshot(options.host, options.port)).reviews.filter(
            reviewNamed(options.review),
          );
          const [review] = reviews;
          if (!review) throw noReviewNamed(options.review, options.host, options.port);
          if (reviews.length > 1) {
            throw new Error(
              `${reviews.length} reviews match "${options.review}"; name one by its ID from comment snapshot`,
            );
          }
          const path = `/api/review-summary?${reviewQuery(review.selection)}`;
          const response = await serverFetch(options.host, options.port, path, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(30000),
          });
          await checkResponse(response);
          console.log(JSON.stringify(await response.json()));
        } catch (error) {
          reportError(error, options.port, options.host);
        }
      },
    );

  comment
    .command('status')
    .description(
      'Report delivered, read, thinking, replying, or noted for an exact comment revision; accepts JSON via stdin',
    )
    .argument('[json]', 'JSON with reviewId, threadId, messageId, cursor, and status')
    .requiredOption('--port <port>', 'port of a gavel --conversation server', (value: string) =>
      integerInRange(value, 1, 65535),
    )
    .action(async (json: string | undefined, options: { port: number; host: string }) => {
      try {
        if (json === undefined && detectStdinSource() === 'tty') {
          throw new Error('Provide status JSON as an argument or via stdin');
        }
        const body: unknown = JSON.parse(json ?? (await readStdin()));
        const response = await serverFetch(options.host, options.port, '/api/conversation/status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(30000),
        });
        await checkResponse(response);
        console.log(JSON.stringify(await response.json()));
      } catch (error) {
        reportError(error, options.port, options.host);
      }
    });

  comment
    .command('reply')
    .description('Reply to an exact review/thread/message using event IDs; accepts JSON via stdin')
    .argument('[json]', 'JSON with reviewId, threadId, inReplyTo, body, and optional cursor/author')
    .requiredOption('--port <port>', 'port of a gavel --conversation server', (value: string) =>
      integerInRange(value, 1, 65535),
    )
    .action(async (json: string | undefined, options: { port: number; host: string }) => {
      try {
        if (json === undefined && detectStdinSource() === 'tty') {
          throw new Error('Provide reply JSON as an argument or via stdin');
        }
        const body: unknown = JSON.parse(json ?? (await readStdin()));
        const response = await serverFetch(options.host, options.port, '/api/conversation/reply', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(30000),
        });
        await checkResponse(response);
        console.log(JSON.stringify(await response.json()));
      } catch (error) {
        reportError(error, options.port, options.host);
      }
    });
}
