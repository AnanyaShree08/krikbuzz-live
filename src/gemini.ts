import type { Ball } from "./cricket.js";
import { resolveDraft, scoringPhrases } from "./commentary.js";
import { pool } from "./db.js";

export const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
let resumeAt = 0;
export async function batchLines(balls: Ball[]) {
  const key = process.env.GEMINI_API_KEY;
  if (!key || !balls.length || Date.now() < resumeAt) return;
  resumeAt = Date.now() + 30000;
  const claim = await pool.query(`INSERT INTO commentary_budget(day, attempts)
 VALUES ((now() AT TIME ZONE 'America/Los_Angeles')::date,1)
 ON CONFLICT(day) DO UPDATE SET attempts=commentary_budget.attempts+1
 WHERE commentary_budget.attempts<60 RETURNING attempts`);
  if (!claim.rowCount) return;
  const input = balls.map((b, i) => ({ id: i + 1, ...b, structures: scoringPhrases(b) }));
  const res = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(model) +
      ":generateContent",
    {
      method: "POST",
      signal: AbortSignal.timeout(20000),
      headers: { "x-goog-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text: "Write one cricket commentary sentence per id using only that delivery. Vary the structure using its permitted structures. Fill the placeholders with exact player names and numeral plus run or runs. Preserve id. Return JSON array of {id,line}.",
            },
          ],
        },
        contents: [{ role: "user", parts: [{ text: JSON.stringify(input) }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseJsonSchema: {
            type: "array",
            items: {
              type: "object",
              properties: { id: { type: "integer" }, line: { type: "string" } },
              required: ["id", "line"],
            },
          },
          maxOutputTokens: 4096,
        },
      }),
    },
  );
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) resumeAt = Infinity;
    if (res.status === 429)
      resumeAt = Date.now() + Math.max(300, Number(res.headers.get("retry-after")) || 0) * 1000;
    console.warn("Gemini commentary HTTP", res.status);
    return;
  }
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  };
  const raw = data.candidates?.[0]?.content?.parts
    ?.filter((p) => !p.thought)
    .map((p) => p.text)
    .join("");
  if (!raw) return;
  const rows: unknown = JSON.parse(raw);
  if (!Array.isArray(rows)) return;
  return balls.map((ball, i) => {
    const matches = rows.filter((row) => row?.id === i + 1);
    if (matches.length !== 1 || typeof matches[0].line !== "string") return;
    const valid = resolveDraft(ball, matches[0].line);
    if (valid) return { line: valid.line, model, provider: "gemini" as const };
  });
}
