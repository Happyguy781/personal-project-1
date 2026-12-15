# CASE CLOSED

A replayable detective mystery game built with vanilla HTML, CSS, and JavaScript. Single-player saves are stored in browser `localStorage`; procedurally generated cases need no paid API.

## Run locally

Open `index.html` in a modern browser. For the smoothest local setup, serve the folder with any static file server (for example `npx serve .`) and visit the local address it prints. No build step is required.

## Play

- Collect evidence, interview suspects, take private notes, and connect clues on the evidence board.
- Submit an accusation with supporting evidence and reasoning to receive a score, XP, a rank, and a case report.
- Generate cases by category and difficulty, use hints, review case history and achievements, or play the date-seeded daily mystery.
- Every generated mystery chooses the culprit and solution before generating evidence. Core clues corroborate the culprit through access, physical trace, and timeline evidence. Red herrings are explicitly non-probative.
- The fictional missing-person category is non-graphic and resolves as a safe disappearance.

## Multiplayer setup

Online rooms are optional and require a Supabase project:

1. In Supabase, enable **Anonymous Sign-Ins** under Authentication providers.
2. Run [`supabase-schema.sql`](./supabase-schema.sql) once in the project's SQL Editor.
3. In the game's Multiplayer section, enter the project URL and anon public key on each detective's browser.
4. Create a room and share its six-character code. The host starts the shared case and reveals the leaderboard when ready.

The room payload contains the public case only, never the generated answer key. In cooperative mode, the team is scored on its combined clues and whether any teammate identifies the culprit. In competitive mode, each submitted accusation is scored individually. Supabase credentials are saved only in the current browser; use only the project's anon public key, never a service-role key.

## Tests

Run the generator checks with Node.js:

```text
node tests/case-engine.test.js
```

The test generates 500 seeded cases and verifies solvability invariants, clue support, answer-key separation, category/location/solution variety, non-graphic missing-person handling, and daily-seed reproducibility.

## Publish

CASE CLOSED is a static application. Deploy the repository root to any HTTPS static host, with `index.html` as the entry page. No build output or server-side environment variables are required.

- Use HTTPS for browser storage, Supabase anonymous authentication, and CDN resources.
- Do not publish a Supabase service-role key. The multiplayer setup accepts only the project's anon/publishable key.
- Supply a unique domain in the Supabase Authentication URL configuration if authentication redirects are restricted.
- Run the test command above before every release.
