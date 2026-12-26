let retryAt = 0;

// Returns null on any problem (no key, limit reached, timeout), so every caller needs a fallback.
export async function llm(system: string, user: string): Promise<string | null> {
  const key = process.env.GROQ_API_KEY;
  if (!key || Date.now() < retryAt) return null;
  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      signal: AbortSignal.timeout(3000),
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
        reasoning_effort: "low", max_completion_tokens: 300,
        messages: [{ role: "system", content: system }, { role: "user", content: user }],
      }),
    });
    if (res.status === 429) {
      const seconds = Number(res.headers.get("retry-after"));
      const cooldown = Number.isFinite(seconds) && seconds > 0 ? seconds : 60;
      retryAt = Math.max(retryAt, Date.now() + cooldown * 1000);
    }
    if (!res.ok) { console.warn("LLM error", res.status); return null; }
    const data = await res.json() as { choices?: { message?: { content?: string } }[] };
    return data.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  }
}
