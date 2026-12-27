import { getDb } from "../db/database";

const POLL_MS = 1000;
// Bun drops connections that stay silent for 10 seconds.
const HEARTBEAT_MS = 5000;

const encoder = new TextEncoder();
const CHANGE = encoder.encode("event: change\ndata:\n\n");
const HEARTBEAT = encoder.encode(": ping\n\n");

const listeners = new Set<ReadableStreamDefaultController<Uint8Array>>();
let timers: ReturnType<typeof setInterval>[] = [];

function broadcast(chunk: Uint8Array): void {
  for (const listener of listeners) listener.enqueue(chunk);
}

/** SQLite changes this number when another connection commits a write. */
function readDataVersion(): number | undefined {
  return getDb()
    .query<{ data_version: number }, []>("PRAGMA data_version")
    .get()?.data_version;
}

function startTimers(): void {
  let lastVersion = readDataVersion();
  timers = [
    setInterval(() => {
      const version = readDataVersion();
      if (version === lastVersion) return;
      lastVersion = version;
      notifyChange();
    }, POLL_MS),
    setInterval(() => broadcast(HEARTBEAT), HEARTBEAT_MS),
  ];
}

function stopTimers(): void {
  for (const timer of timers) clearInterval(timer);
  timers = [];
}

/**
 * Tells every open page that the data changed. Writes from other processes,
 * such as the MCP server, are noticed by polling; this process's own writes
 * don't move the data version, so the API calls this after each one.
 */
export function notifyChange(): void {
  broadcast(CHANGE);
}

/** A server-sent event stream with a "change" event for every data change. */
export function openEventStream(): Response {
  let listener: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      listener = controller;
      if (listeners.size === 0) startTimers();
      listeners.add(listener);
      // Sends the headers right away, so the browser knows it is connected.
      listener.enqueue(HEARTBEAT);
    },
    cancel() {
      listeners.delete(listener);
      if (listeners.size === 0) stopTimers();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
    },
  });
}
