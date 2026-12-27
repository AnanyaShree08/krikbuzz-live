# Krikbuzz Live · 2½-minute walkthrough

Before recording, sign in on a local build. Let a few balls arrive so the service worker can save the public scorecard. Keep the browser network panel ready.

**0:00–0:20 · Live**  
“A cricket fan can lose a crucial over on a weak connection. Here everyone follows the same simulated match. Watch the score, strike and run rate update as each delivery arrives.”

**0:20–0:45 · Predict**  
Choose the next over’s run range. “The first delivery closes this window. A database constraint prevents a second pick. I get ten points for the right range, three for an adjacent range. The server saves the points with the over’s final delivery.”

**0:45–1:05 · Scorecard and Insights**  
Show the batting and bowling tables, red wicket markers and run chart. “These come from saved deliveries. A wide increases the total without using up a legal ball.” Return to My picks and compare the actual runs and points with the current-match leaderboard.

**1:05–1:30 · Ask**  
Use **Use voice** on a supported browser or type “How many fours and sixes were hit?”. Press **Ask**, then expand the score snapshot to verify the counts. Ask “How many wickets fell?” and “Who will win?” Show the calculated answer and refusal. “Code counts the events. Groq can select a calculated insight when I ask for momentum.”

**1:30–1:55 · Commentary**  
Open the latest-ball details. Read its actual source. “We prepare commentary asynchronously. The server validates the names and result. A slow response can help a later delivery. Cached or bundled wording keeps the feed moving if the provider is down.”

**1:55–2:30 · Disconnect**  
Go offline for several balls, then reconnect without refreshing. Show the missed deliveries in order. “React remembers the last sequence. Express and the WebSocket hub read Postgres in pages and catch up before switching to live events.” If time permits, reload offline to show the saved timestamp. Restore connectivity. “A larger deployment would distribute the same committed events across several WebSocket servers.”
