const HELP = `Usage: bun run kin <command> [args]

Commands:
  mcp                          Start the MCP stdio server
  seed                         Seed the database with sample family data
  import-gedcom <file> [opts]  Import a .ged or .zip GEDCOM file
`;

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);

  if (!command || command === "-h" || command === "--help") {
    console.log(HELP.trimEnd());
    return;
  }

  switch (command) {
    case "mcp": {
      const { runMcp } = await import("./mcp");
      await runMcp();
      return;
    }
    case "seed": {
      const { runSeed } = await import("./seed");
      runSeed();
      return;
    }
    case "import-gedcom": {
      const { runImportGedcom } = await import("./import-gedcom");
      runImportGedcom(args);
      return;
    }
    default: {
      console.error(`Unknown command: ${command}\n`);
      console.error(HELP.trimEnd());
      process.exit(1);
    }
  }
}

export {};

await main();
