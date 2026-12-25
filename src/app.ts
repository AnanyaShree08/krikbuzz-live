import express, { type ErrorRequestHandler } from "express";
import { authRouter } from "./auth.js";
import { matchRouter } from "./matches.js";

export const app = express();
app.set("trust proxy", 1); // Render sits in front of the app
app.use(express.json({ limit: "10kb" }));
app.use(express.static("public"));
app.get("/api/health", (_req, res) => void res.json({ status: "ok" }));
app.use("/api/auth", authRouter);
app.use("/api/matches", matchRouter);

const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  if (!err.status) console.error(err);
  res.status(err.status ?? 500).json({ error: err.status ? "Bad request" : "Server error" });
};
app.use(onError);
