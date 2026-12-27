import { rename, unlink, writeFile } from "node:fs/promises";
import { commentaryFrames, commentaryOutcomes, renderCommentary } from "../src/commentary.js";
import { buildExampleBalls } from "./commentary-examples.js";

const key = process.env.GEMINI_API_KEY;
if (!key) throw new Error("Set GEMINI_API_KEY in your local .env or shell.");

const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
const schema = {
  type: "array",
  items: {
    type: "object",
    properties: { id: { type: "integer" }, line: { type: "string" } },
    required: ["id", "line"],
  },
};
const instructions = [
  "Write one short cricket commentary line per delivery. Each delivery has its own facts and allowed outcomes.",
  "Pick one frame and insert one of that delivery's allowed outcomes verbatim for {outcome}.",
  "Keep all other placeholders and punctuation exactly as written. Vary the wording across deliveries.",
  "Return one object with id and line for every supplied delivery. Copy its id exactly.",
  `Allowed frames: ${JSON.stringify(commentaryFrames)}`,
].join("\n");

const deliveries = buildExampleBalls().map((ball, i) => ({ id: i + 1, ball, outcomes: commentaryOutcomes(ball) }));
const linesById = new Map<number, string>();
const batchSize = 30;
for (let offset = 0; offset < deliveries.length; offset += batchSize) {
  const batch = deliveries.slice(offset, offset + batchSize);
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "x-goog-api-key": key, "content-type": "application/json" },
    signal: AbortSignal.timeout(45_000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: instructions }] },
      contents: [{ role: "user", parts: [{ text: JSON.stringify(batch) }] }],
      generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema, maxOutputTokens: 4096 },
    }),
  });
  if (res.status === 429) {
    const retryAfter = res.headers.get("retry-after");
    throw new Error(retryAfter ? `Gemini rate limit. Retry-After: ${retryAfter}.` : "Gemini rate limit. Run again after your quota resets.");
  }
  if (!res.ok) throw new Error(`Gemini returned HTTP ${res.status} for the batch starting at delivery ${offset + 1}.`);

  const result = await res.json() as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
  const text = result.candidates?.[0]?.content?.parts?.filter(part => !part.thought).map(part => part.text).join("");
  if (!text) throw new Error(`Gemini returned no text for the batch starting at delivery ${offset + 1}.`);
  const rows: unknown = JSON.parse(text);
  if (!Array.isArray(rows) || rows.length !== batch.length) throw new Error("Gemini returned the wrong number of deliveries.");

  const byId = new Map(batch.map(({ id, ball }) => [id, ball]));
  for (const row of rows) {
    const ball = byId.get(row?.id);
    if (!ball || linesById.has(row.id) || !renderCommentary(ball, row.line)) {
      throw new Error(`Invalid, unknown or duplicate commentary for delivery ${row?.id}.`);
    }
    linesById.set(row.id, row.line);
  }
}

const lines = deliveries.map(({ id }) => linesById.get(id));
const destination = new URL("../src/demo-commentary.json", import.meta.url);
const temporary = new URL(`../src/demo-commentary.${process.pid}.tmp`, import.meta.url);
try {
  await writeFile(temporary, `${JSON.stringify({ model, lines }, null, 2)}\n`, "utf8");
  await rename(temporary, destination);
} finally {
  await unlink(temporary).catch(error => { if (error.code !== "ENOENT") throw error; });
}
console.log(`Saved ${lines.length} validated commentary lines from ${model}.`);
