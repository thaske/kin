import { getCurrentTreeSlug, getDb, treeExists } from "../db/database";

const POLL_MS = 1000;
// Bun drops connections that stay silent for 10 seconds.
const HEARTBEAT_MS = 5000;

const encoder = new TextEncoder();
const CHANGE = encoder.encode("event: change\ndata:\n\n");
const HEARTBEAT = encoder.encode(": ping\n\n");

type Listener = ReadableStreamDefaultController<Uint8Array>;
const listenersByTree = new Map<string, Set<Listener>>();
const lastVersionByTree = new Map<string, number | undefined>();
let timers: ReturnType<typeof setInterval>[] = [];

function totalListeners(): number {
  let count = 0;
  for (const set of listenersByTree.values()) count += set.size;
  return count;
}

function broadcastToTree(slug: string, chunk: Uint8Array): void {
  const listeners = listenersByTree.get(slug);
  if (!listeners) return;
  for (const listener of listeners) listener.enqueue(chunk);
}

function broadcastToAll(chunk: Uint8Array): void {
  for (const listeners of listenersByTree.values()) {
    for (const listener of listeners) listener.enqueue(chunk);
  }
}

/** SQLite changes this number when another connection commits a write. */
function readDataVersion(slug: string): number | undefined {
  if (!treeExists(slug)) return undefined;
  return getDb(slug)
    .query<{ data_version: number }, []>("PRAGMA data_version")
    .get()?.data_version;
}

function startTimers(): void {
  timers = [
    setInterval(() => {
      for (const slug of listenersByTree.keys()) {
        const version = readDataVersion(slug);
        if (version === lastVersionByTree.get(slug)) continue;
        lastVersionByTree.set(slug, version);
        notifyChange(slug);
      }
    }, POLL_MS),
    setInterval(() => broadcastToAll(HEARTBEAT), HEARTBEAT_MS),
  ];
}

function stopTimers(): void {
  for (const timer of timers) clearInterval(timer);
  timers = [];
}

/**
 * Tells every open page on this tree that its data changed. Writes from other
 * processes, such as the MCP server, are noticed by polling; this process's own
 * writes don't move the data version, so the API calls this after each one.
 */
export function notifyChange(slug = getCurrentTreeSlug()): void {
  broadcastToTree(slug, CHANGE);
}

/** Tells every open page on every tree to refresh (e.g. tree list changed). */
export function notifyAllTrees(): void {
  broadcastToAll(CHANGE);
}

/** A server-sent event stream with a "change" event for every data change. */
export function openEventStream(slug = getCurrentTreeSlug()): Response {
  let listener: Listener;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      listener = controller;
      const hadListeners = totalListeners() > 0;
      let set = listenersByTree.get(slug);
      if (!set) {
        set = new Set();
        listenersByTree.set(slug, set);
        lastVersionByTree.set(slug, readDataVersion(slug));
      }
      set.add(listener);
      if (!hadListeners) startTimers();
      // Sends the headers right away, so the browser knows it is connected.
      listener.enqueue(HEARTBEAT);
    },
    cancel() {
      const set = listenersByTree.get(slug);
      if (set) {
        set.delete(listener);
        if (set.size === 0) {
          listenersByTree.delete(slug);
          lastVersionByTree.delete(slug);
        }
      }
      if (totalListeners() === 0) stopTimers();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
    },
  });
}
