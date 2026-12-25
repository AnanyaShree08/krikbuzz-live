# Krikbuzz Live
Live cricket match centre: https://krikbuzz-live-uh5b.onrender.com

## Architecture
React (Vite) -> Express REST API and `ws` hub -> Postgres. A built-in simulator plays the `demo` match forever. Groq is optional.

## Run
1. Node 22 and Postgres. Copy `.env.example` to `.env` and fill it in.
2. `npm install && npm run build && npm run dev`
3. Tests: `npm test` (the database test runs only when `DATABASE_URL` is set in the shell).
4. Load test: `node scripts/load-test.mjs <url>`

## Design
- **Sequence and replay:** every ball has an increasing `seq`. A reconnecting client sends `since`; live balls are held while missed ones are sent.
- **Scoring:** calculated from stored balls. Wides and no-balls are not legal balls.
- **Predictions:** next over only, one per fan (database unique rule), sharing a queue with ball creation.
- **AI safeguards:** code calculates every statistic; the model only classifies questions. AI commentary containing digits is rejected. Templates are used when the model is unavailable.
- **Moderation:** word list, then model. **Chat limit:** 5 messages per 10 s.

## Known limits
- One server only: queue, rate limits and sockets are in memory (no Redis).
- AI commentary is requested at most every 10 s; other balls use templates.
- "Ask the match" covers a fixed set of questions about the current match.
- Replaying from a very old `seq` is not paged. No innings summary.
