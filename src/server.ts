import { getDb } from "./db/database";
import { createApp } from "./web/app";

// Initialize database and data directories on startup
getDb();

export const app = createApp();

const port = Number(process.env.PORT || 3000);
if (import.meta.main) {
  console.log(`Kin web app running at http://localhost:${port}`);
}

export default {
  port,
  fetch: app.fetch,
};
