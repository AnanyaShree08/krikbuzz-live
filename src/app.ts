import express, { type ErrorRequestHandler } from "express";
import { authRouter } from "./auth.js";
import { matchRouter } from "./matches.js";

export const app = express();
app.set("trust proxy", 1); // Render sits in front of the app
app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy":
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self' ws: wss:; object-src 'none'; base-uri 'none'",
  });
  next();
});
app.use(express.json({ limit: "10kb" }));
app.use(express.static("public"));
app.get("/api/health", (_req, res) => void res.json({ status: "ok" }));
app.use("/api/auth", authRouter);
app.use("/api/matches", matchRouter);

const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  if(res.headersSent)return _next(err);
  if (!err.status) console.error(err);
  res.status(err.status ?? 500).json({ error: err.status ? "Bad request" : "Server error" });
};
app.use(onError);
