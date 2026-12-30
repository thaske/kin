import { join } from "node:path";

const bin = (name: string) => join(process.cwd(), "node_modules/.bin", name);

function buildSteps(fix: boolean): Record<string, string[]> {
  return {
    build: [bin("vite"), "build"],
    typecheck: [bin("tsc"), "--noEmit"],
    lint: fix
      ? [bin("biome"), "check", "--write", "."]
      : [bin("biome"), "check", "."],
    arch: [bin("depcruise"), "src", "--config", ".dependency-cruiser.cjs"],
    deadcode: [bin("knip")],
    test: ["bun", "test", "./src"],
  };
}

function parseArgs(args: string[]): { fix: boolean; steps: string[] } {
  const allSteps = Object.keys(buildSteps(false));
  if (args.includes("-h") || args.includes("--help")) {
    console.log(`Usage: bun run check [--fix] [${allSteps.join(" | ")}]`);
    process.exit(0);
  }

  const fix = args.includes("--fix");
  const requested = args.filter((arg) => arg !== "--fix");
  if (requested.length === 0) return { fix, steps: allSteps };

  const unknown = requested.filter((name) => !allSteps.includes(name));
  if (unknown.length > 0) {
    console.error(
      `Unknown check(s): ${unknown.join(", ")}. Available: ${allSteps.join(", ")}`,
    );
    process.exit(1);
  }
  return { fix, steps: requested };
}

const { fix, steps } = parseArgs(process.argv.slice(2));
const commands = buildSteps(fix);

for (const name of steps) {
  console.log(`\n==> ${name}`);
  const proc = Bun.spawn(commands[name], {
    stdout: "inherit",
    stderr: "inherit",
    stdin: "inherit",
  });
  const code = await proc.exited;
  if (code !== 0) {
    process.exit(code);
  }
}
