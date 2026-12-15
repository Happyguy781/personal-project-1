# CASE CLOSED

A replayable detective mystery game built with vanilla HTML, CSS, and JavaScript. Single-player saves are stored in browser `localStorage`; procedurally generated cases need no paid API.

## Run locally

Open `index.html` in a modern browser. For the smoothest local setup, serve the folder with any static file server and visit the local address it prints. No build step is required.

## Play

- Collect evidence, interview suspects, take private notes, and connect clues on the evidence board.
- Submit an accusation with supporting evidence and reasoning to receive a score, XP, a rank, and a case report.
- Generate cases by category and difficulty, use hints, review case history and achievements, or play the date-seeded daily mystery.
- Every generated mystery chooses the culprit and solution before generating evidence. Core clues corroborate the culprit through access, physical trace, and timeline evidence. Red herrings are explicitly non-probative.
- The fictional missing-person category is non-graphic and resolves as a safe disappearance.

## Tests

Run the generator checks with Node.js:

```text
node tests/case-engine.test.js
```

The test generates 500 seeded cases and verifies solvability invariants, clue support, category/location/solution variety, non-graphic missing-person handling, and daily-seed reproducibility.

## Publish

CASE CLOSED is a static application. Deploy the repository root to any HTTPS static host, with `index.html` as the entry page. No build output or server-side environment variables are required.
