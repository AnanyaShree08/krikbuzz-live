# Krikbuzz Live

[Live match centre](https://krikbuzz-live-uh5b.onrender.com) · [Two-minute walkthrough](DEMO.md)

Fans need to follow a fast chase through network drops, check claims against the scorecard and compete before the next over starts. Krikbuzz generates fresh five-over matches, saves every ball before publication and resumes from the browser’s last sequence number. The same deliveries drive the live score, innings charts, player tables and answers.

## Architecture

```mermaid
flowchart LR
  Sim[Node simulator] --> Queue[Serialized writes]
  Fan[React + Vite] --> API[Express REST]
  API --> Queue
  Queue --> DB[(PostgreSQL)]
  DB --> WS[WebSocket replay]
  Queue --> WS
  WS --> Fan
  Sim -. delivery batches .-> Gemini
  Sim -. upcoming ball .-> Groq
  Groq --> Cache[Validated outcome cache]
  Cache --> Sim
```

TypeScript runs on both sides. One Node process owns the simulator and the WebSocket hub. PostgreSQL holds the durable state.

| Table | Purpose |
|---|---|
| users | Unique email, bcrypt hash, name and server-assigned role |
| matches | Match identifier and current cycle |
| balls | Match and sequence primary key, cycle, innings, over, event JSON and commentary |
| predictions | Unique user/match/cycle/innings/over, bucket, points, actual runs, cancellation |
| chat | User, match, message and server timestamp |
| commentary_cache | Validated wording, model and last attempt per outcome |

History is retained indefinitely. Indexes support cycle replay, over settlement and recent chat. Monitor storage on the free plan. Before pruning, archive and define an oldest available cursor. The server runs additive schema changes at startup.

## Run locally

Use Node 22.13+ and a local PostgreSQL database. Copy `.env.example` to `.env`. Set `DATABASE_URL` and a long random `JWT_SECRET`. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` to create a separate admin on startup. `PORT` defaults to 3000. Optional server-only `GROQ_API_KEY` and `GROQ_MODEL` enable Groq. Keep credentials out of Git.

```sh
npm ci
npm run build
npm run dev
```

Open http://localhost:3000. Rebuild after frontend edits. Use `npm test` for unit tests. The contract suite requires a **disposable local** database with DATABASE_URL and JWT_SECRET in the shell. Use `node --env-file=.env scripts/benchmark.mjs` after building for a temporary local test schema. Run only with a local test database.

## API

Paths below start at `/api`. Authenticated requests use `Authorization: Bearer <token>`.

| Method and path | Inputs and output |
|---|---|
| GET /health | status ok |
| POST /auth/signup, /auth/login | email and password, plus name for signup → token and user |
| GET /matches | Current score, next prediction window, recap, cycle and initial cursor |
| GET /matches/:id/balls?since=42 | Ordered balls strictly after 42. Add &limit=50 for a page (1–500), nextSince and hasMore |
| POST /matches/:id/simulate | Admin only, advance one delivery |
| POST /matches/:id/predictions | Signed in, innings, over, bucket and optional cycle. Late or duplicate picks return 409 |
| GET /matches/:id/predictions | Signed in, latest 50 personal picks |
| GET /matches/:id/leaderboard | Top 50 cumulative. Add ?scope=current for this cycle |
| GET or POST /matches/:id/chat | Recent messages or authenticated text. Abuse returns 422, rate limit 429 |
| POST /matches/:id/ask | Authenticated question → answer and cycle |

Use `/ws?matchId=demo&since=42`. The client ignores duplicates and reconnects on gaps with jittered backoff. A cycle resets the scoreboard while sequence numbers continue. The server reads replay pages of 128 and tracks new commits until caught up. A slow live socket is disconnected above 1 MiB buffered.

## Rules and safeguards

- The first delivery locks an over, including a wide. Runs include extras. A pick earns 10 for the correct range (0–5, 6–10, 11+), 3 for a neighbouring range or 0 otherwise. Partial overs settle at innings end. Future unplayed overs are voided. The final ball and awards share one SQL statement.
- Ask parses supported statistics, players, innings, overs and recent windows. TypeScript computes results. For “Explain the momentum”, Groq can select a highlight by index. The response comes from calculated facts. Recaps use deterministic wording. The most productive over measures runs added, without claiming causality.
- Moderation checks a local word list then tries Groq. A timeout or quota error leaves local screening active. Chat allows five attempts per ten seconds. JWTs expire after seven days. The browser uses local storage, so protect against script injection.

## Demo commentary (M6)

Each five-over innings is simulated from fresh random outcomes and the stored match history. After broadcasting a delivery, the server simulates the next one privately and starts preparing its commentary. The timer and admin route use the same queue. A restart resumes from the last committed ball.

Optional `GEMINI_API_KEY` enables runtime batches on the server. With a demo viewer connected, the simulator privately prepares up to 30 randomized deliveries. Each request uses local delivery IDs. A line must have a unique matching ID and pass server-side validation before its ball is published. The server stores the accepted line and its source, never future balls. The commentary_budget table caps Gemini at 60 attempts per Pacific day. Authentication failures disable Gemini until restart and rate limits pause it for at least five minutes. The fallback chain runs independently.

Groq receives the delivery facts and a constrained writing prompt. The server validates the exact phrasing and fills names, bat runs and extras from the ball. It uses a fresh response if ready at delivery time, otherwise it checks for validated Groq wording for the same scoring outcome, then the [bundled AI wording](src/demo-commentary.json). A late response can serve a future ball. Published lines stay stable on replay. Open **How was the latest ball called?** for the source, model and inputs.

Postgres reserves one Groq commentary request per outcome per rolling 24 hours, including failed attempts. Six legal run outcomes, six no-ball outcomes, a wicket and a wide give a ceiling of 14 commentary attempts, with at least 15 seconds between attempts on one instance. Chat and insight selection use their own calls on the same Groq quota. Keep the existing `GROQ_API_KEY` on Render. Missing credentials or quota leave the feed running with bundled wording.

To refresh the bundled wording, set `GEMINI_API_KEY` in your local `.env` and run `npm run commentary:generate`. The script sends up to three requests, validates one response per fixture delivery, and replaces the file only after all batches pass. `GEMINI_MODEL` can override the default `gemini-3.5-flash-lite`. Review the changed lines and run `npm test` before deploying them.


## Measured local performance

One sequential run on the development machine with PostgreSQL and model calls disabled. Each group received 12 accelerated deliveries and replayed two missed deliveries. Delivery time includes creation through receipt by the last viewer. API time measures GET /api/matches. Memory includes the server and clients in one process. Warm-up affects comparisons.

| Viewers connected / replayed | Missing / duplicate | Worst delivery | Worst API | Combined RSS |
|---|---|---|---|---|
| 10 / 10 | 0 / 0 | 326 ms | 67 ms | 73 MiB |
| 50 / 50 | 0 / 0 | 42 ms | 10 ms | 81 MiB |
| 100 / 100 | 0 / 0 | 37 ms | 6 ms | 88 MiB |

## Render and limits

Use a single web service, build with `npm ci && npm run build`, start with `npm start`, and configure the server variables above. Check /api/health and test reconnect on the deployed URL. Free instances can sleep. Production latency depends on the network and database. The match feed is simulated. Full REST history streams in chunks of 128 deliveries and the question grammar is finite. A future multi-instance build needs one simulator owner, shared rate limits, transactional prediction locking and pub/sub across WebSocket hubs.
## Ask and verify

Try “How many balls did Aarav face?”, “How many fours and sixes were hit?”, “How many wickets fell?” or “How many runs were scored in the first over?”. An over without an innings qualifier refers to the current innings. Player questions need a player who appears in the requested data. Each answer includes the match and last delivery used. Expand the score snapshot to check totals while that match is still on screen.

Supported browsers offer **Use voice**. Speech recognition uses the browser's service, which may process audio remotely. Review or edit the transcript and press **Ask**. Only the submitted text goes to the match API. Typed questions work independently of microphone access.
