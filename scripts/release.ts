import { $ } from "bun";
import pkg from "../package.json";

const bumps = ["major", "minor", "patch"];
const index = bumps.indexOf(process.argv[2]);
if (index < 0 || process.argv.length !== 3) {
  console.error("Usage: bun run release <major|minor|patch>");
  process.exit(1);
}

if (!/^\d+\.\d+\.\d+$/.test(pkg.version)) {
  throw new Error(`Expected a stable version, got ${pkg.version}`);
}
const version = pkg.version
  .split(".")
  .map((part, i) => (i < index ? part : i === index ? Number(part) + 1 : 0))
  .join(".");
const tag = `v${version}`;

if ((await $`git branch --show-current`.text()).trim() !== "master") {
  throw new Error("Switch to master before releasing.");
}
if (await $`git status --porcelain`.text()) {
  throw new Error("Commit or stash your changes before releasing.");
}
if (await $`git tag --list ${tag}`.text()) {
  throw new Error(`${tag} already exists.`);
}

console.log(`Releasing Kin ${tag}`);
await $`bun run check`;
await Bun.write(
  "package.json",
  `${JSON.stringify({ ...pkg, version }, null, 2)}\n`,
);
await $`git commit -m ${tag} -- package.json`;
await $`git tag -a ${tag} -m ${tag}`;
await $`git push --atomic origin master refs/tags/${tag}`;
