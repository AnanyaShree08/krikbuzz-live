# Krikbuzz Live architecture

One Node process runs the match simulator, Express routes and WebSocket hub. PostgreSQL stores the match history. React builds the scorecard from deliveries.

```mermaid
flowchart LR
  Browser[React client] -->|HTTP| API[Express]
  API -->|predictions and admin deliveries| Queue[Single writer queue]
  API -->|accounts, chat and queries| DB[(PostgreSQL)]
  Sim[Simulator] --> Queue
  Sim -.->|upcoming deliveries| AI[Gemini and Groq]
  AI -.->|validated drafts| Drafts[Prepared commentary]
  Drafts -->|ready lines only| Queue
  Queue -->|save ball and settle predictions| DB
  Queue -->|after commit| WS[WebSocket hub]
  DB -->|ordered replay| WS
  WS --> Browser
```

## Follow a delivery

1. [The simulator](src/simulator.ts) generates the next delivery. [The writer](src/balls.ts) uses a matching prepared ball when available and chooses a commentary line without waiting for a provider.
2. The writer saves the ball and any prediction settlement in one SQL statement. An over closes after six legal deliveries or when the innings ends. Wides and no-balls add runs without advancing the legal count.
3. After the database succeeds, the writer notifies [the hub](src/ws.ts). [The browser](web/live.ts) tracks the last accepted sequence and reconnects on a gap.

## Reconnecting during play

If a fan last saw sequence 120, the browser reconnects with `since=120`. The hub registers the socket before querying PostgreSQL. It reads up to 128 balls at a time in sequence order. During replay, live notifications advance the socket's latest known sequence without sending those balls out of order. If 124 arrives while the hub sends 121–123, it reads again for 124 before switching to live delivery. The browser ignores sequences it already accepted.

## Data model

See [the database schema](src/db.ts).

| Table | Purpose and constraints |
| --- | --- |
| users | Unique email, password hash, name and role |
| matches | Match ID and current cycle. A new simulated game increments the cycle. |
| balls | Primary key (match_id, seq). Sequence continues across cycles. Each row includes cycle, innings, over, delivery data and commentary. |
| predictions | Unique per user, match, cycle, innings and over. Stores the guess, actual runs, points and void status. |
| chat | Message ID, match, author, text and timestamp |
| commentary_cache | Validated wording and last attempt per outcome |
| commentary_budget | Daily Gemini attempt count |

## AI and failure modes

[Gemini](src/gemini.ts) can draft up to 30 upcoming demo deliveries per batch with a viewer connected. [Commentary validation](src/commentary.ts) checks permitted wording against delivery facts. [Line selection](src/live-commentary.ts) can use prepared drafts, cached Groq wording or bundled wording, with a template as a last resort. The stored source distinguishes these paths. This keeps delivery independent of provider latency. A fresh model response for every ball is not guaranteed.

[Ask the Match](src/ask.ts) calculates statistics from stored balls. For momentum questions, Groq can select an index into computed highlights. Invalid choices fall back to the computed facts. [Chat moderation](src/moderate.ts) checks a word list first. If the provider fails, abuse outside that list can slip through.

## Scaling trade-offs

A single queue orders prediction writes and deliveries within one process. Multiple independent writers could race when assigning sequence numbers. Each hub also knows only its own sockets. Large audiences increase socket memory, outbound traffic and replay queries during reconnect bursts.

To scale, keep one authoritative writer per match, distribute committed events to multiple hubs through a broker such as Redis Pub/Sub, and recover missed sequences from PostgreSQL. Share rate limits across instances. Measure delivery latency, socket buffers and database load during reconnect bursts before claiming capacity.
