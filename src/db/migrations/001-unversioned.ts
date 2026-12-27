import type { Database } from "bun:sqlite";

/** Features that were tried and removed: note redirects, undoing rejections, evidence labels. */
function dropUnusedTables(db: Database): void {
  db.exec(`DROP TABLE IF EXISTS note_redirects;
           DROP TABLE IF EXISTS rejected_proposals;`);
  const hasQualifier = db
    .query(
      "SELECT 1 FROM pragma_table_info('relationship_notes') WHERE name = 'qualifier'",
    )
    .get();
  if (hasQualifier)
    db.exec("ALTER TABLE relationship_notes DROP COLUMN qualifier;");
}

/**
 * Notes used to hold one file themselves. Several could share a file, so it is
 * unique per note rather than overall.
 */
function moveNoteFiles(db: Database): void {
  db.exec(`CREATE TABLE attachments_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
      file_path TEXT NOT NULL,
      original_name TEXT NOT NULL,
      UNIQUE (note_id, file_path)
    );`);
  const hasTable = db
    .query("SELECT 1 FROM sqlite_master WHERE name = 'attachments'")
    .get();
  if (hasTable)
    db.exec(`INSERT INTO attachments_new (id, note_id, file_path, original_name)
               SELECT id, note_id, file_path, original_name FROM attachments;
             DROP TABLE attachments;`);
  db.exec(`INSERT OR IGNORE INTO attachments_new (note_id, file_path, original_name)
      SELECT id, file_path,
        COALESCE((SELECT original_name FROM attachments_new a WHERE a.file_path = n.file_path), file_path)
      FROM notes n WHERE file_path IS NOT NULL AND file_path != '' ORDER BY id;
    ALTER TABLE attachments_new RENAME TO attachments;
    DROP VIEW IF EXISTS v_research_inbox;
    ALTER TABLE notes DROP COLUMN file_path;`);
}

/** Databases from before versions were recorded, so it checks what each one needs. */
export function upgradeUnversioned(db: Database): void {
  const columns = db
    .query<{ name: string }, []>(`PRAGMA table_info(people)`)
    .all();
  if (columns.length === 0) return;

  let recreateView = false;
  if (!columns.some((c) => c.name === "external_id")) {
    db.exec(`ALTER TABLE people ADD COLUMN external_id TEXT;`);
    recreateView = true;
  }
  if (!columns.some((c) => c.name === "gender")) {
    db.exec(`ALTER TABLE people ADD COLUMN gender TEXT;`);
    recreateView = true;
  }
  if (!columns.some((c) => c.name === "slug")) {
    db.exec("ALTER TABLE people ADD COLUMN slug TEXT");
    recreateView = true;
  }
  if (recreateView) {
    db.exec(`DROP VIEW IF EXISTS v_person_profile;`);
  }

  const noteColumns = db
    .query<{ name: string }, []>("PRAGMA table_info(notes)")
    .all();
  if (noteColumns.length && !noteColumns.some((c) => c.name === "category")) {
    db.exec(`ALTER TABLE notes ADD COLUMN category TEXT CHECK (category IN ('source', 'memory', 'research', 'story'));
             DROP VIEW IF EXISTS v_research_inbox;`);
  }

  dropUnusedTables(db);
  if (noteColumns.some((c) => c.name === "file_path")) moveNoteFiles(db);

  db.transaction(() => {
    // SQLite cannot alter a CHECK constraint or column default in place.
    const parentTable = db
      .query<{ sql: string }, []>(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'parent_child'",
      )
      .get();
    if (!parentTable || parentTable.sql.includes("'unspecified'")) return;
    const author = db
      .query<{ name: string }, []>("PRAGMA table_info(parent_child)")
      .all()
      .some((c) => c.name === "created_by")
      ? "created_by"
      : "'user'";
    db.exec(`CREATE TABLE parent_child_new (
      parent_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      child_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      type TEXT DEFAULT 'biological' CHECK (type IN ('unspecified', 'biological', 'adoptive', 'step')),
      created_by TEXT DEFAULT 'user' CHECK (created_by IN ('user', 'agent')),
      PRIMARY KEY (parent_id, child_id),
      CHECK (parent_id != child_id)
    );
    INSERT INTO parent_child_new SELECT parent_id, child_id, type, ${author} FROM parent_child;
    DROP TABLE parent_child;
    ALTER TABLE parent_child_new RENAME TO parent_child;`);
  }).immediate();

  const partnershipColumns = db
    .query<{ name: string }, []>(`PRAGMA table_info(partnerships)`)
    .all();
  if (
    partnershipColumns.length > 0 &&
    !partnershipColumns.some((c) => c.name === "created_by")
  ) {
    db.exec(
      `ALTER TABLE partnerships ADD COLUMN created_by TEXT DEFAULT 'user' CHECK (created_by IN ('user', 'agent'));`,
    );
  }
  allowDivorced(db);
}

/** SQLite cannot alter a CHECK constraint in place, so the table is rebuilt. */
function allowDivorced(db: Database): void {
  const table = db
    .query<{ sql: string }, []>(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'partnerships'",
    )
    .get();
  if (!table?.sql.includes("IN ('married', 'partner')")) return;
  db.exec(`CREATE TABLE partnerships_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      person_a_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      person_b_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      type TEXT DEFAULT 'married' CHECK (type IN ('married', 'partner', 'divorced')),
      start_date TEXT,
      end_date TEXT,
      created_by TEXT DEFAULT 'user' CHECK (created_by IN ('user', 'agent')),
      CHECK (person_a_id < person_b_id)
    );
    INSERT INTO partnerships_new (id, person_a_id, person_b_id, type, start_date, end_date, created_by)
      SELECT id, person_a_id, person_b_id, type, start_date, end_date, created_by FROM partnerships;
    DROP TABLE partnerships;
    ALTER TABLE partnerships_new RENAME TO partnerships;`);
}
