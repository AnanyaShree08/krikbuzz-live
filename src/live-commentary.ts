import type { Ball } from "./cricket.js";
import {
  bundledPhrases,
  renderCommentary,
  resolveDraft,
  scoringPhrases,
  templateLine,
} from "./commentary.js";
import corpus from "./demo-commentary.json" with { type: "json" };
import { pool } from "./db.js";
import { llm } from "./llm.js";

type Draft = { line: string; model: string; provider?: "gemini" };
export type CallSource = "gemini-batch" | "groq-live" | "groq-cache" | "bundled-ai" | "template";
const phrases = [...new Set(corpus.lines)];
const cached = new Map<string, Draft>();
const nextCheck = new Map<string, number>();
let nextRequest = 0;
const day = 86_400_000;

function outcomeKey(ball: Ball) {
  return [ball.wicket, ball.extra ?? "legal", ball.runs, ball.extraRuns].join("/");
}

// Called between deliveries. Postgres reserves at most one request per outcome
// per 24 hours across restarts. The simulator has 14 possible outcome keys.
export async function draftAhead(ball: Ball): Promise<Draft | undefined> {
  if (!process.env.GROQ_API_KEY) return;
  const key = outcomeKey(ball);
  const now = Date.now();
  if (now < (nextCheck.get(key) ?? 0)) return;
  nextCheck.set(key, now + 15_000);
  const { rows } = await pool.query(
    "SELECT line, model, attempted_at FROM commentary_cache WHERE outcome=$1",
    [key],
  );
  const old = rows[0];
  if (old?.model && old.line && resolveDraft(ball, old.line))
    cached.set(key, { line: old.line, model: old.model });
  if (old && now < old.attempted_at.getTime() + day) {
    nextCheck.set(key, old.attempted_at.getTime() + day);
    return;
  }
  if (Date.now() < nextRequest) return;
  nextRequest = Date.now() + 15_000;
  const claim = await pool.query(
    `INSERT INTO commentary_cache (outcome) VALUES ($1) ON CONFLICT (outcome) DO UPDATE
     SET attempted_at=now() WHERE commentary_cache.attempted_at <= now() - interval '24 hours'
     RETURNING attempted_at`,
    [key],
  );
  if (!claim.rowCount) return;
  nextCheck.set(key, claim.rows[0].attempted_at.getTime() + day);
  const reply = await llm(
    "Write a single sentence describing this cricket delivery. Follow one of the permitted sentence structures exactly. Fill in the batter and bowler names. Express batRuns and extras as a numeral followed by run or runs, for example 1 run or 2 runs. End with a period.",
    JSON.stringify({ delivery: ball, structures: scoringPhrases(ball) }),
    true,
  );
  const validated = reply && resolveDraft(ball, reply);
  if (!validated) return;
  const { line } = validated;
  const model = process.env.GROQ_MODEL || "openai/gpt-oss-20b";
  await pool.query("UPDATE commentary_cache SET line=$2, model=$3 WHERE outcome=$1", [key, line, model]);
  const draft = { line, model };
  cached.set(key, draft);
  return draft;
}

export function callDelivery(
  ball: Ball,
  variation: number,
  fresh?: Draft,
  recent: readonly string[] = [],
): { text: string; source: CallSource; model?: string } {
  const draft = fresh ?? cached.get(outcomeKey(ball));
  if (draft) {
    const text = resolveDraft(ball, draft.line)?.text;
    if (text && !recent.includes(text))
      return {
        text,
        source: draft.provider === "gemini" ? "gemini-batch" : fresh ? "groq-live" : "groq-cache",
        model: draft.model,
      };
  }
  const allowed = [
    ...bundledPhrases(ball),
    ...phrases.map((line) => renderCommentary(ball, line)).filter((text): text is string => !!text),
  ];
  const unused = allowed.filter((line) => !recent.includes(line));
  const choices = unused.length ? unused : allowed;
  const text = choices[variation % choices.length];
  return text
    ? { text, source: "bundled-ai", model: corpus.model }
    : { text: templateLine(ball), source: "template" };
}
