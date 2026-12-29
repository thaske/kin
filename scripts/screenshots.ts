import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

const CANONICAL_PAGES = [
  "tree",
  "person",
  "people",
  "inbox",
  "research",
] as const;
type CanonicalPage = (typeof CANONICAL_PAGES)[number];
type Theme = "light" | "dark";

interface Options {
  pages: string[];
  outDir: string;
  widths: number[];
  height: number;
  themes: Theme[];
  build: boolean;
}

interface TargetInfo {
  type: string;
  url: string;
  webSocketDebuggerUrl: string;
}

interface CdpResponse {
  id: number;
  result?: Record<string, unknown>;
  error?: { message: string };
}

interface PeopleResponse {
  items: Array<{ id: number; first_name: string }>;
}

const HELP = `Usage: bun run screenshots [options] [pages...]

Pages: ${CANONICAL_PAGES.join(", ")} (default: all)
       Also accepts explicit routes starting with / (e.g. /people/1)

Options:
  --out <dir>      Output directory (default: tmp/screenshots)
  --docs           Write to docs/screenshots (README refresh)
  --widths <list>  Comma-separated viewport widths (default: 1280)
  --height <px>    Viewport height (default: 800)
  --theme <mode>   light | dark | both (default: light)
  --no-build       Skip running vite build
  -h, --help       Show this help`;

function parseWidths(raw: string): number[] {
  const widths = raw.split(",").map((part) => Number(part.trim()));

  if (widths.some((w) => !Number.isInteger(w) || w <= 0)) {
    throw new Error(`Invalid --widths value: "${raw}"`);
  }

  return widths;
}

function parseThemes(raw: string): Theme[] {
  if (raw === "light") return ["light"];
  if (raw === "dark") return ["dark"];
  if (raw === "both") return ["light", "dark"];
  throw new Error(`Invalid --theme value: "${raw}". Use: light, dark, or both`);
}

function isCanonicalPage(value: string): value is CanonicalPage {
  return (CANONICAL_PAGES as readonly string[]).includes(value);
}

function parseHeight(raw: string): number {
  const height = Number(raw);
  if (!Number.isInteger(height) || height <= 0) {
    throw new Error(`Invalid --height value: "${raw}"`);
  }
  return height;
}

function parseCliArgs(args: string[]): Options {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      out: { type: "string" },
      docs: { type: "boolean", default: false },
      widths: { type: "string", default: "1280" },
      height: { type: "string", default: "800" },
      theme: { type: "string", default: "light" },
      "no-build": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values.help) {
    console.log(HELP);
    process.exit(0);
  }

  const outDir = resolve(
    process.cwd(),
    values.docs ? "docs/screenshots" : (values.out ?? "tmp/screenshots"),
  );
  const targets = positionals.length > 0 ? positionals : [...CANONICAL_PAGES];
  for (const target of targets) {
    if (!isCanonicalPage(target) && !target.startsWith("/")) {
      throw new Error(
        `Unknown page "${target}". Use: ${CANONICAL_PAGES.join(", ")} or a /route`,
      );
    }
  }

  return {
    pages: targets,
    outDir,
    widths: parseWidths(values.widths),
    height: parseHeight(values.height),
    themes: parseThemes(values.theme),
    build: !values["no-build"],
  };
}

function getFreePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const srv = createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (!addr || typeof addr === "string") {
        srv.close(() => reject(new Error("Failed to allocate port")));
        return;
      }
      const { port } = addr;
      srv.close((err) => (err ? reject(err) : resolvePort(port)));
    });
  });
}

async function findChrome(): Promise<string> {
  const candidates = [
    process.env.CHROME,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    Bun.which("google-chrome"),
    Bun.which("chromium"),
    Bun.which("chromium-browser"),
  ].filter((p): p is string => Boolean(p));

  for (const candidate of candidates) {
    if (await Bun.file(candidate).exists()) {
      return candidate;
    }
  }
  throw new Error(
    "Chrome/Chromium not found. Set the CHROME environment variable to its path.",
  );
}

async function waitFor<T>(
  label: string,
  fn: () => Promise<T | null>,
  timeoutMs = 20_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value !== null) return value;
    } catch {
      // Retry until timeout.
    }
    await Bun.sleep(200);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

class CdpClient {
  private ws: WebSocket;
  private nextId = 0;
  private pending = new Map<
    number,
    [(value: Record<string, unknown>) => void, (error: Error) => void]
  >();

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.onmessage = (event) => {
      const msg = JSON.parse(String(event.data)) as CdpResponse;
      const entry = this.pending.get(msg.id);
      if (!entry) return;
      this.pending.delete(msg.id);
      if (msg.error) {
        entry[1](new Error(msg.error.message));
      } else {
        entry[0](msg.result ?? {});
      }
    };
  }

  static async connect(wsUrl: string): Promise<CdpClient> {
    const ws = new WebSocket(wsUrl);
    await new Promise<void>((ok, bad) => {
      ws.onopen = () => ok();
      ws.onerror = () => bad(new Error("CDP WebSocket connection failed"));
    });
    return new CdpClient(ws);
  }

  send(
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<Record<string, unknown>> {
    return new Promise((ok, bad) => {
      const id = ++this.nextId;
      this.pending.set(id, [ok, bad]);
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression: string): Promise<unknown> {
    const result = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
    });
    const exception = result.exceptionDetails as
      | { exception?: { description?: string } }
      | undefined;
    if (exception) {
      throw new Error(exception.exception?.description ?? "Page script failed");
    }
    return (result.result as { value?: unknown } | undefined)?.value;
  }

  close(): void {
    this.ws.close();
  }
}

async function runChecked(
  cmd: string[],
  env: Record<string, string | undefined>,
  label: string,
): Promise<void> {
  const proc = Bun.spawn(cmd, {
    env,
    stdout: "pipe",
    stderr: "pipe",
  });
  const code = await proc.exited;
  if (code !== 0) {
    const out = await new Response(proc.stdout).text();
    const err = await new Response(proc.stderr).text();
    throw new Error(`${label} failed (exit ${code}):\n${out}\n${err}`.trim());
  }
}

function outputName(
  page: string,
  width: number,
  theme: Theme,
  options: Options,
): string {
  const base = page.startsWith("/")
    ? page.replace(/^\/+/, "").replaceAll("/", "-") || "root"
    : page;
  const parts = [base];
  if (options.widths.length > 1) parts.push(String(width));
  if (options.themes.length > 1 || theme === "dark") parts.push(theme);
  return `${parts.join("-")}.png`;
}

function resolveRoute(page: string, edmundId: number): string {
  switch (page) {
    case "tree":
      return "/";
    case "person":
      return `/people/${edmundId}`;
    case "people":
      return "/people";
    case "inbox":
    case "research":
      return "/archive";
    default:
      return page;
  }
}

async function waitForPageReady(cdp: CdpClient): Promise<void> {
  await waitFor(
    "page render",
    async () => {
      const ready = await cdp.eval(
        `document.readyState === "complete" && Boolean(document.querySelector("#root")?.textContent?.trim())`,
      );
      return ready ? true : null;
    },
    10_000,
  );
  await Bun.sleep(600);
}

async function clickAriaButton(cdp: CdpClient, label: string): Promise<void> {
  await cdp.eval(`(() => {
    const btn = document.querySelector(${JSON.stringify(`button[aria-label="${label}"]`)});
    if (!btn) throw new Error(${JSON.stringify(`No button labelled "${label}"`)});
    btn.click();
  })()`);
  await Bun.sleep(400);
}

async function preparePage(cdp: CdpClient, page: string): Promise<void> {
  if (page === "tree") {
    await clickAriaButton(cdp, "Hide children");
    await clickAriaButton(cdp, "Fit to view");
    await Bun.sleep(300);
  } else if (page === "research") {
    await cdp.eval(`(() => {
      const btn = Array.from(document.querySelectorAll("button")).find(
        (el) => el.textContent?.trim() === "Research",
      );
      if (!btn) throw new Error("No Research tab");
      btn.click();
    })()`);
    await Bun.sleep(400);
  }
}

async function captureAll(
  cdp: CdpClient,
  baseUrl: string,
  edmundId: number,
  options: Options,
): Promise<void> {
  await cdp.send("Page.enable");

  for (const theme of options.themes) {
    await cdp.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: theme }],
    });

    for (const width of options.widths) {
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width,
        height: options.height,
        deviceScaleFactor: 2,
        mobile: false,
      });

      for (const page of options.pages) {
        const route = resolveRoute(page, edmundId);
        await cdp.send("Page.navigate", { url: `${baseUrl}${route}` });
        await waitForPageReady(cdp);
        await preparePage(cdp, page);

        const shot = await cdp.send("Page.captureScreenshot");
        const filename = outputName(page, width, theme, options);
        await Bun.write(
          join(options.outDir, filename),
          Buffer.from(String(shot.data), "base64"),
        );
        console.log(`saved ${join(options.outDir, filename)}`);
      }
    }
  }
}

async function main(): Promise<void> {
  const options = parseCliArgs(process.argv.slice(2));
  const chromePath = await findChrome();

  if (options.build) {
    await runChecked(["bun", "run", "build"], process.env, "vite build");
  }

  const workDir = await mkdtemp(join(tmpdir(), "kin-screenshots-"));
  const dataDir = join(workDir, "data");
  const chromeDir = join(workDir, "chrome");
  await mkdir(dataDir, { recursive: true });
  await mkdir(options.outDir, { recursive: true });

  const children: Array<ReturnType<typeof Bun.spawn>> = [];
  let cdp: CdpClient | null = null;
  let cleaned = false;

  const cleanup = async () => {
    if (cleaned) return;
    cleaned = true;
    cdp?.close();
    for (const child of children) {
      try {
        child.kill();
      } catch {
        // Already exited.
      }
    }
    await Promise.allSettled(children.map((child) => child.exited));
    await rm(workDir, { recursive: true, force: true });
  };

  const onSignal = () => {
    void cleanup().finally(() => process.exit(130));
  };
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);

  try {
    const serverEnv = { ...process.env, KIN_DATA_DIR: dataDir };
    await runChecked(["bun", "src/cli.ts", "seed"], serverEnv, "seed");

    const port = await getFreePort();
    const chromePort = await getFreePort();
    const baseUrl = `http://127.0.0.1:${port}`;

    children.push(
      Bun.spawn(["bun", "src/server.ts"], {
        env: { ...serverEnv, PORT: String(port), KIN_HOST: "127.0.0.1" },
        stdout: "ignore",
        stderr: "ignore",
      }),
    );

    const people = await waitFor<PeopleResponse>("Kin server", async () => {
      const res = await fetch(`${baseUrl}/api/people`);
      if (!res.ok) return null;
      return (await res.json()) as PeopleResponse;
    });

    const edmund = people.items.find((p) => p.first_name === "Edmund");
    if (!edmund) throw new Error("Seeded demo person Edmund not found");

    children.push(
      Bun.spawn(
        [
          chromePath,
          "--headless=new",
          `--remote-debugging-port=${chromePort}`,
          `--user-data-dir=${chromeDir}`,
          "--no-first-run",
          "--hide-scrollbars",
          baseUrl,
        ],
        { stdout: "ignore", stderr: "ignore" },
      ),
    );

    const pageTarget = await waitFor<TargetInfo>("Chrome CDP", async () => {
      const res = await fetch(`http://127.0.0.1:${chromePort}/json`);
      if (!res.ok) return null;
      const targets = (await res.json()) as TargetInfo[];
      return (
        targets.find((t) => t.type === "page" && t.url.startsWith(baseUrl)) ??
        null
      );
    });

    cdp = await CdpClient.connect(pageTarget.webSocketDebuggerUrl);
    await captureAll(cdp, baseUrl, edmund.id, options);
  } finally {
    await cleanup();
  }
}

await main();
