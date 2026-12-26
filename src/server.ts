import { getDb } from "./db/database";
import { createApp } from "./web/app";

// Initialize database and data directories on startup
getDb();

export const app = createApp();

// Kin has no login, so it only listens on this machine unless told otherwise.
const hostname = process.env.KIN_HOST || "127.0.0.1";
const port = Number(process.env.PORT || 3000);
if (import.meta.main) {
  console.log(`Kin web app running at http://localhost:${port}`);
}

export default {
  hostname,
  port,
  fetch: app.fetch,
};
