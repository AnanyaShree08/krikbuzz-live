import type { RequestHandler } from "express";
export function limit(max: number, windowMs: number): RequestHandler {
  const records = new Map<string, number[]>();
  setInterval(() => {
    for (const [key, list] of records) if (list.at(-1)! <= Date.now() - windowMs) records.delete(key);
  }, windowMs).unref();
  return (req, res, next) => {
    const key = String(res.locals.user?.id ?? req.ip);
    const now = Date.now(),
      recent = (records.get(key) ?? []).filter((n) => n > now - windowMs);
    if (recent.length >= max) {
      res.status(429).json({ error: "Too many attempts. Try again shortly." });
      return;
    }
    records.set(key, [...recent, now]);
    next();
  };
}
