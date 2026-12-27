import { getDb } from "./db/database";
import { MAX_UPLOAD_BYTES } from "./storage/uploads";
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
  // Room for several attachments of the largest size in one submission.
  maxRequestBodySize: 4 * MAX_UPLOAD_BYTES,
  fetch: app.fetch,
};
