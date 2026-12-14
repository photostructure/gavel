---
title: Make every gavel HTTP route mean what its method says
priority: p1
section: Server
---

# HTTP methods match their meaning

## Goal

Claude, Codex, and Gemini should use gavel's HTTP API correctly the first time, guessing
from HTTP alone. So gavel follows RFC 9110: GET and HEAD never change anything, PUT
replaces a resource and repeating it changes nothing more, DELETE removes one, and POST
does everything else. A GET and a PUT on the same path read and write the same thing.

This matters for safety too. With the access token gone, another site's page can make the
browser send a GET with no `Origin` (an `<img>`, a link), which `requestRefusal` cannot
refuse; it cannot send a POST, PUT, or DELETE without an `Origin`. A GET that changes
state is therefore one any web page can trigger.

The commit "remove the access token" landed after the GET fixes below. No compatibility
paths: gavel's callers are agents started the same day, and the page ships with the server.

## Routes that break the rule

These GETs changed state (traced through the code on `fe5c7ee8`):

- `GET /api/review-summary`: `getReviewSummary` calls `Conversation.getSummary`, whose
  private `getReview` creates a review when none exists. Codex reproduced the effect (R167-D):
  an `<img>` on another site asking for `?base=HEAD^&target=staged` adds an empty review
  that `verdictTabReviews` treats as the newest staged one, hiding the pending tab.
- `GET /api/comments-json` and `GET /api/comments-output`: `getOrCreateCommentSession`
  adds an in-memory comment session for any selection, and `Conversation.getThreads`
  creates the review the same way.
- `GET /api/approval` (`--ship-it` only): `Conversation.getApproval` creates the review.

Fixed already: `GET /api/diff` selected the diff it returned, until `ae2d14e2` moved that to
`POST /api/diff`.

Fix, in the commit "stop GET routes from creating reviews": `Conversation`'s read methods
(`getThreads`, `getSummary`, `getApproval`, `getAppliedOps`, `getReviewedVersion`,
`withProgress`) read a review, or its saved state and progress, without adding it. A read
also leaves the server's record of reviews another server owns alone, so a review read while
its owner ran is still saved here once the owner stops. The new `Conversation.open` adds a
review; the launch calls it, and so does the page's `POST /api/diff`, which keeps the diff
the page opens discoverable by agents as its `GET /api/comments-json` used to. The comment
GETs read a session without keeping it.

Enforced by the server test "GET routes change nothing, even for a selection the server has
never seen". It lists every GET route from the Express router, calls each for a selection
the server has never seen, and compares the conversation snapshot before and after. A new
GET route fails it until the test gets a sample URL for it. The snapshot does not show the
ownership record, so the integration test "saves a review it only read while another server
owned it, once that server stops" covers that.

Allowed (00-9 A): two GETs mark presence while the request stays open, which ends
when it closes, or a second later for `gavel wait`'s listener, so its badge stays steady
between polls. The live socket's handshake marks a reviewer connected; browsers send it
an `Origin`, so another site cannot open it. `GET /api/conversation/events?listener=…`,
which `gavel wait` sends, shows "Agent listener attached" while it waits. Another site's
page can hold one open, but only while the event log is empty: Claude's reviewer
reproduced it, and the reviewer's first comment ends it. The AGENTS.md rule allows presence
that lasts only while a request is open, plus that second.

## Routes whose method or name would surprise a first-time caller

Breaking changes are fine. Per 00-10 A, the commit "give five routes the method and path HTTP
implies", after the token removal, made these renames with no compatibility paths:

- `PUT /api/review-summary` writes what `GET /api/review-summary` reads; it was
  `POST /api/conversation/summary`, which took the review's ID in the body. Both now name the
  review in the query (`?review=<name>`, or `?base=<base>&target=<target>`). The PUT refuses a
  request that names none instead of falling back to the browser's review, and
  `gavel comment summary --review <review>` builds the query from a name, label, or ID.
- `GET /api/comments` reads what `POST /api/comments` writes; it was `GET /api/comments-json`.
  `GET /api/comments-output` stays for the plain-text report.
- `PUT /api/reviews/:name/capture` replaces a capture at an expected version; it was a POST.
- `PATCH /api/reviews/:name` with `{ name }` renames a review; it was
  `POST /api/reviews/:name/rename`.
- `PUT /api/comments/:threadId/resolution` sets a thread's state; it was a POST.

These stay as they are:

- `POST /api/diff` returns a diff and makes it current, which no other route does. Its
  alternative was `PUT /api/selection`, followed by `GET /api/diff`, at one more request
  per page load.
- Requests without a selection fall back to the diff the browser last selected
  (`currentSelection`), so the same GET answers differently after someone clicks in a
  browser. Not proposed yet: removing it needs every caller to name its review, and the
  CLI's `comment add` documents the fallback ("the review the viewer last loaded").

Routes that already follow the rule: `GET /api/reviews/:name`, `POST /api/reviews`,
`DELETE /api/reviews/:name`, `POST /api/reviews/:name/withdraw`, `GET /api/diff`,
`GET /api/generated-status/*`, `GET /api/revisions`, `GET /api/line-count/*`,
`GET /api/blob/*`, `POST /api/comments`, `POST /api/review-ops`,
`POST /api/comment-imports`, `DELETE /api/comments/:threadId`,
`PUT /api/auto-viewed-patterns`, `POST /api/open-in-editor`, `PUT /api/approval`,
`DELETE /api/approval`, `POST /api/inbox/attach`, `GET /api/local-control`,
`GET /api/inbox`, `GET /api/presence`, `GET /api/conversation/snapshot`,
`POST /api/conversation/status`, `POST /api/conversation/reply`. `POST /api/ship-it` is
already slated for deletion in `p1-20261114-remove-backward-compat.md`.

## The rule in AGENTS.md

"HTTP methods mean what RFC 9110 says", under "Design Principles", states the goal above for
every session that works on gavel.

## Decisions

- 00-7 B (Matthew, 2026-12-04): make `GET /api/diff` read-only rather than patch the
  `Sec-Fetch-Site` check or require a custom header. Landed as `ae2d14e2`.
- 00-8 A, read from Matthew's reply (2026-12-04): "follow standard HTTP methods and design
  a system that would be how casual observers would assume it would work". Reads never
  create state; no custom header.
- 00-9 A, accepted as recommended (2026-12-05): the AGENTS.md rule allows presence that lasts
  only while a GET stays open, plus the one-second grace `ReviewPresence.connectListener` gives
  a listener between polls; `gavel wait` keeps its GET listener.
- 00-10 A, accepted as recommended (2026-12-05): make the five renames listed above in one
  commit after the token removal; `POST /api/diff` stays.
- 00-13 A, accepted as recommended (2026-12-05): add the rule to AGENTS.md as the plan
  quoted it, plus the presence exception from 00-9, in its own commit after the token removal.
- 00-15 A (Matthew, 2026-12-05): the summary's PUT names its review in the query the way its GET
  does, and `gavel comment summary` takes `--review <review>` (a name, label, or ID, as
  `comment snapshot --review` does) instead of a `reviewId` in its JSON. Matthew asked which
  form agents find more intuitive; the query matches every other route's `?review=`.
