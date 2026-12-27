import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { openPage } from "./browser";
import { addFamily, addHypotheses, idOf } from "./demo";

const HELP = `Usage: bun run screenshots [name...]

Takes screenshots with a made-up family, in its own database, server and
browser profile, so real data never appears. With no names, retakes the
README's pages.

  README      tree person people inbox hints
  Hypotheses  hypotheses-tree hypotheses-list hypotheses-review hypotheses-phone

Environment: OUT (default docs/screenshots), THEME (light or dark),
CHROME (path to Chrome), DEMO_PORT (4100), CHROME_PORT (9388)`;

const root = resolve(import.meta.dir, "../..");
const {
  OUT = join(root, "docs/screenshots"),
  THEME = "light",
  CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
} = process.env;
const port = Number(process.env.DEMO_PORT ?? 4100);
const chromePort = Number(process.env.CHROME_PORT ?? 9388);
const url = `http://127.0.0.1:${port}`;

interface Shot {
  path: () => string;
  /** Laptop-sized unless set, so the UI reads well when scaled down. */
  size?: [width: number, height: number];
  /** Buttons to press before the capture. */
  clicks?: string[];
}

const README: Record<string, Shot> = {
  // Hides the youngest generation and refits, so the cards are larger.
  tree: { path: () => "/", clicks: ["Hide children", "Fit to view"] },
  person: { path: () => `/people/${idOf("Edmund")}` },
  people: { path: () => "/people" },
  inbox: { path: () => "/inbox" },
  hints: { path: () => "/review" },
};

const HYPOTHESES: Record<string, Shot> = {
  "hypotheses-tree": { path: () => "/" },
  "hypotheses-list": { path: () => "/", clicks: ["Hypotheses"] },
  "hypotheses-review": {
    path: () => "/",
    clicks: ["Hypotheses", "Stanislaw", "Confirm..."],
  },
  "hypotheses-phone": {
    path: () => "/",
    size: [390, 844],
    clicks: ["Hypotheses", "Show Frank Marlow on tree"],
  },
};

const names = process.argv.slice(2);
if (names.includes("-h") || names.includes("--help")) {
  console.log(HELP);
  process.exit(0);
}
const unknown = names.filter((name) => !(name in README || name in HYPOTHESES));
if (unknown.length > 0) {
  console.error(`Unknown screenshot: ${unknown.join(", ")}\n\n${HELP}`);
  process.exit(1);
}
const wanted = names.length > 0 ? names : Object.keys(README);

const responds = (address: string) =>
  fetch(address, { signal: AbortSignal.timeout(1000) }).then(
    (response) => response.ok,
    () => false,
  );

async function waitFor(address: string) {
  for (let i = 0; i < 80; i++) {
    if (await responds(address)) return;
    await Bun.sleep(250);
  }
  throw new Error(`Timed out waiting for ${address}`);
}

function runOnce(command: string[], env: Record<string, string> = {}) {
  const { exitCode, stdout, stderr } = Bun.spawnSync(command, {
    cwd: root,
    env: { ...process.env, ...env },
  });
  if (exitCode !== 0)
    throw new Error(`${command.join(" ")} failed\n${stdout}${stderr}`);
}

const work = mkdtempSync(join(tmpdir(), "kin-screenshots-"));
const running: Bun.Subprocess[] = [];

function start(command: string[], env: Record<string, string> = {}) {
  running.push(
    Bun.spawn(command, {
      cwd: root,
      env: { ...process.env, ...env },
      stdout: "ignore",
      stderr: "ignore",
    }),
  );
}

async function takeShots(shots: Record<string, Shot>) {
  const page = await openPage(chromePort, THEME);
  for (const [name, shot] of Object.entries(shots)) {
    if (!wanted.includes(name)) continue;
    await page.go(url + shot.path(), ...(shot.size ?? [1280, 800]));
    for (const button of shot.clicks ?? []) await page.click(button);
    await page.capture(join(OUT, `${name}.png`));
    console.log(`Saved ${join(OUT, `${name}.png`)}`);
  }
}

try {
  // Never talk to a server or browser that this script did not start.
  for (const address of [
    `${url}/api/tree`,
    `http://127.0.0.1:${chromePort}/json`,
  ]) {
    if (await responds(address))
      throw new Error(`Something is already running at ${address}`);
  }
  const demo = {
    KIN_DATA_DIR: join(work, "data"),
    KIN_HOST: "127.0.0.1",
    PORT: String(port),
  };
  runOnce(["bun", "run", "build"]);
  runOnce(["bun", "src/cli.ts", "seed"], demo);
  start(["bun", "src/server.ts"], demo);
  start([
    CHROME,
    "--headless=new",
    `--remote-debugging-port=${chromePort}`,
    `--user-data-dir=${join(work, "chrome")}`,
    "--no-first-run",
    "--hide-scrollbars",
    "about:blank",
  ]);
  await Promise.all([
    waitFor(`${url}/api/tree`),
    waitFor(`http://127.0.0.1:${chromePort}/json`),
  ]);

  await addFamily(url);
  await takeShots(README);
  if (wanted.some((name) => name in HYPOTHESES)) {
    await addHypotheses();
    await takeShots(HYPOTHESES);
  }
} finally {
  for (const child of running) child.kill();
  await Promise.all(running.map((child) => child.exited));
  rmSync(work, { recursive: true, force: true, maxRetries: 5 });
}
