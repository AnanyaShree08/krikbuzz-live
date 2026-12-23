import { app } from "./app.js";
import { initDb } from "./db.js";
import { seedAdmin } from "./auth.js";
import { startSimulator } from "./balls.js";
import { attachWs } from "./ws.js";

if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is not set");
await initDb();
await seedAdmin();
const port = Number(process.env.PORT ?? 3000);
const server = app.listen(port, () => console.log(`Listening on ${port}`));
attachWs(server);
startSimulator();
