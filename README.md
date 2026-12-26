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
- **AI safeguards:** code calculates every statistic. Groq classifies questions and helps moderate chat. Demo commentary uses model-authored lines validated against the facts of each delivery, with player names and run counts filled from ball data.
- **Moderation:** word list, then model. **Chat limit:** 5 messages per 10 s.
- **Innings recap:** the final ball carries three AI-authored highlights filled from match data. The recap is saved with the ball and stays visible after a new match starts. Prediction points are committed with the over's final delivery, so the leaderboard can refresh immediately.

## Demo commentary (M6)

The simulator repeats a seeded 64-delivery match. [The bundled commentary](src/demo-commentary.json) was generated offline by ChatGPT and covers every delivery in the fixture. The server saves the line with the ball and sends both in the same WebSocket event. Reconnects and REST replay read the saved line. Runtime commentary uses zero model requests, even with connected viewers.

Deploy with the existing `npm run build` and `npm start` commands. Keep `GROQ_API_KEY` on Render for moderation and "Ask the match." `GEMINI_API_KEY` is only for optional local regeneration. A match already in progress when deploying can finish with template commentary before the seeded replay starts. Historical deliveries keep their saved commentary, with a template for old deliveries that have no saved line.

To refresh the bundled wording, set `GEMINI_API_KEY` in your local `.env` and run `npm run commentary:generate`. The script sends up to three requests, validates one response per fixture delivery, and replaces the file only after all batches pass. `GEMINI_MODEL` can override the default `gemini-3.5-flash-lite`. Review the changed lines and run `npm test` before deploying them.

## Known limits
- One server only: queue, rate limits and sockets are in memory (no Redis).
- "Ask the match" covers a fixed set of questions about the current match.
- Replaying from a very old `seq` is not paged.
