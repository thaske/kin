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
      to: { path: "^src/(domain|storage|web|client|server|cli|mcp|seed)" },
    },
    {
      name: "validation-is-leaf",
      severity: "error",
      comment:
        "src/domain/validation.ts must stay pure with no db or domain dependencies.",
      from: { path: "^src/domain/validation\\.ts$" },
      to: { path: "^src/(?!shared/)" },
    },
    {
      name: "domain-is-pure",
      severity: "error",
      comment:
        "Domain modules must not depend on web, storage, client, or entrypoint layers.",
      from: { path: "^src/domain/" },
      to: { path: "^src/(web|storage|client|server|cli|mcp|seed)" },
    },
    {
      name: "storage-no-domain-or-web",
      severity: "error",
      comment: "Storage helpers must not depend on domain or web layers.",
      from: { path: "^src/storage/" },
      to: { path: "^src/(domain|web|client)" },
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
      comment: "Browser client code must not import server-side modules.",
      from: { path: "^src/client/" },
      to: { path: "^src/(db|domain|storage|web)" },
    },
    {
      name: "shared-is-leaf",
      severity: "error",
      comment:
        "src/shared/ holds pure types and helpers used by both client and server.",
      from: { path: "^src/shared/" },
      to: { path: "^src/(?!shared/)" },
    },
    {
      name: "no-orphans",
      severity: "error",
      comment: "Avoid dead, unreferenced modules.",
      from: {
        orphan: true,
        pathNot: [
          "^src/(server|cli|kin\\.test)\\.ts$",
          "^src/client/main\\.tsx$",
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
