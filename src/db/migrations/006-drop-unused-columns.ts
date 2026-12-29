import type { Database } from "bun:sqlite";

/** Drops columns that 005 and the first history schema added but nothing uses. */
export function dropUnusedColumns(db: Database): void {
  const unused = {
    parent_child: ["assessment", "confidence"],
    siblings: ["assessment", "confidence"],
    partnerships: ["assessment", "confidence"],
    facts: ["assessment"],
    attachments: ["issue"],
    imports: ["original"],
  };
  for (const [table, columns] of Object.entries(unused))
    for (const column of columns)
      if (
        db
          .query("SELECT 1 FROM pragma_table_info(?) WHERE name = ?")
          .get(table, column)
      )
        db.exec(`ALTER TABLE ${table} DROP COLUMN ${column}`);
}
