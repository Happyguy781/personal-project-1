# CASE CLOSED

A replayable detective mystery game built with vanilla HTML, CSS, and JavaScript. Single-player saves are stored in browser `localStorage`; procedurally generated cases need no paid API.

## Run locally

Install Node.js 18 or newer, then run the server from the project folder:

```text
node server.js
```

Open the address printed by the server (usually `http://localhost:3000`). Multiplayer needs this server; opening `index.html` directly or serving it from a static-only host will not provide the room API. The server uses only Node.js built-in modules, so there is no package installation step.

## Play

- Collect evidence, interview suspects, take private notes, and connect clues on the evidence board.
- Submit an accusation with supporting evidence and reasoning to receive a score, XP, a rank, and a case report.
- Generate cases by category and difficulty, use hints, review case history and achievements, or play the date-seeded daily mystery.
- Every generated mystery chooses the culprit and solution before generating evidence. Core clues corroborate the culprit through access, physical trace, and timeline evidence. Red herrings are explicitly non-probative.
- The fictional missing-person category is non-graphic and resolves as a safe disappearance.

## Self-hosted multiplayer

No Firebase, Supabase, or other multiplayer account is required. Run `node server.js` on a machine that stays online and share the server's game address with players. Players create or join rooms directly in the game using the six-character room code.

- Players on the same local network can open the host computer's LAN address, such as `http://192.168.1.20:3000`.
- For players outside that network, host the Node server on an internet-accessible machine and configure network access and HTTPS. Do not expose an unencrypted public server over the internet.
- The server keeps rooms and guest sessions in memory. Idle rooms expire after 24 hours; restarting the server clears active rooms and sessions. Case progress remains in each player's browser.
- The server accepts `PORT` and `HOST` environment variables. Defaults are port `3000` and host `0.0.0.0`.

The server stores only the sanitized public case, never the generated answer key. Accusations are private to each player until the host closes the room.

## Tests

Run the case-generation and multiplayer API checks with Node.js:

```text
node tests/case-engine.test.js
node tests/multiplayer-server.test.js
```

## Publish

Deploy the Node.js server on a host that can run long-lived Node processes. The static game files and multiplayer API are served from the same origin. A static-only host is suitable for single-player play but cannot run multiplayer rooms.
