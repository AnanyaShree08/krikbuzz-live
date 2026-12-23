import express, { type ErrorRequestHandler } from "express";
import { authRouter } from "./auth.js";

export const app = express();
app.use(express.json({ limit: "10kb" }));
app.get("/api/health", (_req, res) => void res.json({ status: "ok" }));
app.use("/api/auth", authRouter);

const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  if (!err.status) console.error(err);
  res.status(err.status ?? 500).json({ error: err.status ? "Bad request" : "Server error" });
};
app.use(onError);
