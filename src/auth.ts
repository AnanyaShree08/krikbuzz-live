import { limit } from "./limit.js";
import { Router, type RequestHandler } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { pool } from "./db.js";

type User = { id: number; email: string; name: string; role: "fan" | "admin" };

const secret = () => {
  if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is not set");
  return process.env.JWT_SECRET;
};

const session = ({ id, email, name, role }: User) => ({
  token: jwt.sign({ id, role }, secret(), { expiresIn: "7d" }),
  user: { id, email, name, role },
});

export const authRouter = Router();

authRouter.post("/signup", limit(15, 60000), async (req, res) => {
  const { email, password, name } = req.body ?? {};
  if (
    typeof email !== "string" ||
    !/^\S+@\S+\.\S+$/.test(email) ||
    typeof password !== "string" ||
    password.length < 6 ||
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 60 ||
    email.length > 254 ||
    Buffer.byteLength(password) > 72
  ) {
    return void res.status(400).json({ error: "Valid email, name and password (6+ characters) required" });
  }
  const hash = await bcrypt.hash(password, 10);
  // The role is never read from the request, so nobody can sign up as admin.
  const { rows } = await pool.query(
    `INSERT INTO users (email, name, password_hash) VALUES ($1,$2,$3)
     ON CONFLICT (email) DO NOTHING RETURNING *`,
    [email.toLowerCase(), name.trim(), hash],
  );
  if (!rows[0]) return void res.status(409).json({ error: "Email already registered" });
  res.status(201).json(session(rows[0]));
});

// Failed logins per address and email: 10 in 15 minutes.
const failures = new Map<string, number[]>();
setInterval(() => {
  for (const [key, list] of failures) if (list.at(-1)! < Date.now() - 900000) failures.delete(key);
}, 900000).unref();

authRouter.post("/login", limit(30, 60000), async (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== "string" || typeof password !== "string") {
    return void res.status(400).json({ error: "Email and password required" });
  }
  const key = `${req.ip} ${email.toLowerCase()}`;
  const recent = (failures.get(key) ?? []).filter((t) => Date.now() - t < 15 * 60_000);
  if (recent.length >= 10) return void res.status(429).json({ error: "Too many attempts. Try again later." });
  const { rows } = await pool.query("SELECT * FROM users WHERE email=$1", [email.toLowerCase()]);
  if (!rows[0] || !(await bcrypt.compare(password, rows[0].password_hash))) {
    failures.set(key, [...recent, Date.now()]);
    return void res.status(401).json({ error: "Wrong email or password" });
  }
  res.json(session(rows[0]));
});

// Use on protected routes: requireRole("admin") or requireRole("fan", "admin")
export const requireRole =
  (...roles: User["role"][]): RequestHandler =>
  (req, res, next) => {
    try {
      const token = req.headers.authorization?.replace(/^Bearer /, "") ?? "";
      const payload = jwt.verify(token, secret()) as { id: number; role: User["role"] };
      if (!roles.includes(payload.role)) return void res.status(403).json({ error: "Forbidden" });
      res.locals.user = payload;
      next();
    } catch {
      res.status(401).json({ error: "Login required" });
    }
  };

export async function seedAdmin() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) return;
  await pool.query(
    `INSERT INTO users (email, name, password_hash, role) VALUES ($1,'Admin',$2,'admin')
     ON CONFLICT (email) DO NOTHING`,
    [ADMIN_EMAIL.toLowerCase(), await bcrypt.hash(ADMIN_PASSWORD, 10)],
  );
}
