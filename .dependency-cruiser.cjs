/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "Keep the module dependency graph strictly acyclic (DAG).",
      from: {},
      to: {
        circular: true,
      },
    },
    {
      name: "db-is-leaf",
      severity: "error",
      comment:
        "src/db/ is infrastructure and must not depend on domain, storage, or web.",
      from: { path: "^src/db/" },
      to: { path: "^src/(domain|storage|web|client|server|mcp|seed)" },
    },
    {
      name: "validation-is-leaf",
      severity: "error",
      comment:
        "src/domain/validation.ts must stay pure with no db or domain dependencies.",
      from: { path: "^src/domain/validation\\.ts$" },
      to: { path: "^src/" },
    },
    {
      name: "domain-is-pure",
      severity: "error",
      comment:
        "Domain modules must not depend on web, storage, client, or entrypoint layers.",
      from: { path: "^src/domain/" },
      to: { path: "^src/(web|storage|client|server|mcp|seed)" },
    },
    {
      name: "storage-no-domain-or-web",
      severity: "error",
      comment: "Storage helpers must not depend on domain or web layers.",
      from: { path: "^src/storage/" },
      to: { path: "^src/(domain|web|client)" },
    },
    {
      name: "views-no-db-or-routes",
      severity: "error",
      comment:
        "Views are presentation only and must not import db, storage, or routes.",
      from: { path: "^src/web/views/" },
      to: { path: "^src/(db|storage|web/routes)" },
    },
    {
      name: "http-helpers-are-leaf",
      severity: "error",
      comment: "src/web/http.ts must remain a pure HTTP request helper.",
      from: { path: "^src/web/http\\.ts$" },
      to: { path: "^src/" },
    },
    {
      name: "client-is-isolated",
      severity: "error",
      comment: "Browser client scripts must not import server-side modules.",
      from: { path: "^src/client/" },
      to: { path: "^src/(db|domain|storage|web)" },
    },
    {
      name: "no-orphans",
      severity: "error",
      comment: "Avoid dead, unreferenced modules.",
      from: {
        orphan: true,
        pathNot: [
          "^src/(server|mcp|seed|kin\\.test)\\.ts$",
          "^src/client/tree\\.js$",
          "^src/db/schema\\.sql$",
        ],
      },
      to: {},
    },
  ],
  options: {
    doNotFollow: {
      path: "node_modules",
    },
    tsPreCompilationDeps: true,
    tsConfig: {
      fileName: "tsconfig.json",
    },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
      mainFields: ["main", "types", "typings"],
    },
  },
};
