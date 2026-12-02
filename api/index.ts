import { createApp } from "../server/app.js";

// Vercel serverless entry. /tmp is the only writable path there and it is
// ephemeral: saved projects do not survive cold starts (see Phase 4).
const isProd = process.env.NODE_ENV === "production";
export default createApp(isProd ? "/tmp/backend_canvas.db" : "backend_canvas.db");
