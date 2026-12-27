let retryAt = 0;
const calls: number[] = [];

// Returns null on any problem (no key, limit reached, timeout), so every caller needs a fallback.
export async function llm(system: string, user: string, commentary = false): Promise<string | null> {
  const key = process.env.GROQ_API_KEY;
  if (!key || Date.now() < retryAt) return null;
  const now = Date.now();
  while (calls.length && calls[0] <= now - 60000) calls.shift();
  if (calls.length >= 10) return null;
  calls.push(now);
  const model = process.env.GROQ_MODEL || "openai/gpt-oss-20b";
  const structured = commentary && ["openai/gpt-oss-20b", "openai/gpt-oss-120b"].includes(model);
  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      signal: AbortSignal.timeout(3000),
      body: JSON.stringify({
        model,
        ...(structured && {
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "ball_commentary",
              strict: true,
              schema: {
                type: "object",
                additionalProperties: false,
                required: ["line"],
                properties: { line: { type: "string" } },
              },
            },
          },
        }),
        reasoning_effort: "low",
        max_completion_tokens: 300,
        messages: [
          {
            role: "system",
            content: structured ? system + " Respond with a JSON object containing the line." : system,
          },
          { role: "user", content: user },
        ],
      }),
    });
    if (res.status === 429) {
      const seconds = Number(res.headers.get("retry-after"));
      const cooldown = Number.isFinite(seconds) && seconds > 0 ? seconds : 60;
      retryAt = Math.max(retryAt, Date.now() + cooldown * 1000);
    }
    if (!res.ok) {
      console.warn("LLM error", res.status);
      return null;
    }
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) return null;
    if (!structured) return content;
    const line = JSON.parse(content)?.line;
    return typeof line === "string" ? line : null;
  } catch {
    return null;
  }
}
