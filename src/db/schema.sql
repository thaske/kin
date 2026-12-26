PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS people (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  first_name TEXT NOT NULL,
  last_name TEXT,
  birth_date TEXT,
  death_date TEXT,
  bio TEXT,
  photo_path TEXT,
  gender TEXT CHECK (gender IN ('male', 'female', 'other') OR gender IS NULL),
  external_id TEXT,
  created_by TEXT DEFAULT 'user' CHECK (created_by IN ('user', 'agent'))
);

CREATE TABLE IF NOT EXISTS parent_child (
  parent_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  child_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  type TEXT DEFAULT 'biological' CHECK (type IN ('biological', 'adoptive', 'step')),
  created_by TEXT DEFAULT 'user' CHECK (created_by IN ('user', 'agent')),
  PRIMARY KEY (parent_id, child_id),
  CHECK (parent_id != child_id)
);

CREATE TABLE IF NOT EXISTS partnerships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_a_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  person_b_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  type TEXT DEFAULT 'married' CHECK (type IN ('married', 'partner')),
  start_date TEXT,
  end_date TEXT,
  CHECK (person_a_id < person_b_id)
);

CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT,
  body TEXT NOT NULL,
  source TEXT,
  kind TEXT DEFAULT 'hearsay' CHECK (kind IN ('hearsay', 'lead', 'evidence')),
  status TEXT DEFAULT 'inbox' CHECK (status IN ('inbox', 'researching', 'processed', 'disproved')),
  file_path TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS facts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  value TEXT NOT NULL,
  date TEXT,
  place TEXT,
  confidence TEXT DEFAULT 'unverified' CHECK (confidence IN ('proposed', 'unverified', 'likely', 'verified')),
  created_by TEXT DEFAULT 'user' CHECK (created_by IN ('user', 'agent'))
);

CREATE TABLE IF NOT EXISTS note_people (
  note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  PRIMARY KEY (note_id, person_id)
);

CREATE TABLE IF NOT EXISTS fact_notes (
  fact_id INTEGER NOT NULL REFERENCES facts(id) ON DELETE CASCADE,
  note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  PRIMARY KEY (fact_id, note_id)
);

-- Secondary indexes for foreign-key lookups and hot queries
CREATE INDEX IF NOT EXISTS idx_facts_person_id ON facts(person_id);
CREATE INDEX IF NOT EXISTS idx_facts_pending_review ON facts(id)
  WHERE created_by = 'agent' AND confidence = 'proposed';
CREATE INDEX IF NOT EXISTS idx_note_people_person_id ON note_people(person_id);
CREATE INDEX IF NOT EXISTS idx_parent_child_child_id ON parent_child(child_id);
CREATE INDEX IF NOT EXISTS idx_partnerships_person_a ON partnerships(person_a_id);
CREATE INDEX IF NOT EXISTS idx_partnerships_person_b ON partnerships(person_b_id);
CREATE INDEX IF NOT EXISTS idx_notes_status_created ON notes(status, created_at DESC, id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_people_external_id ON people(external_id)
  WHERE external_id IS NOT NULL;

-- FTS5 virtual table for full-text search over notes
CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
  title,
  body,
  source,
  content='notes',
  content_rowid='id'
);

CREATE TRIGGER IF NOT EXISTS notes_ai AFTER INSERT ON notes BEGIN
  INSERT INTO notes_fts(rowid, title, body, source)
  VALUES (new.id, new.title, new.body, new.source);
END;

CREATE TRIGGER IF NOT EXISTS notes_ad AFTER DELETE ON notes BEGIN
  INSERT INTO notes_fts(notes_fts, rowid, title, body, source)
  VALUES ('delete', old.id, old.title, old.body, old.source);
END;

CREATE TRIGGER IF NOT EXISTS notes_au AFTER UPDATE ON notes BEGIN
  INSERT INTO notes_fts(notes_fts, rowid, title, body, source)
  VALUES ('delete', old.id, old.title, old.body, old.source);
  INSERT INTO notes_fts(rowid, title, body, source)
  VALUES (new.id, new.title, new.body, new.source);
END;

-- Views
CREATE VIEW IF NOT EXISTS v_research_inbox AS
SELECT
  n.id,
  n.title,
  n.body,
  n.source,
  n.kind,
  n.status,
  n.file_path,
  n.created_at,
  GROUP_CONCAT(TRIM(p.first_name || ' ' || COALESCE(p.last_name, '')), ', ') AS tagged_people
FROM notes n
LEFT JOIN note_people np ON np.note_id = n.id
LEFT JOIN people p ON p.id = np.person_id
WHERE n.status IN ('inbox', 'researching')
GROUP BY n.id
ORDER BY n.created_at DESC, n.id DESC;

CREATE VIEW IF NOT EXISTS v_person_profile AS
SELECT
  p.id,
  p.first_name,
  p.last_name,
  p.birth_date,
  p.death_date,
  p.bio,
  p.photo_path,
  p.gender,
  p.external_id,
  p.created_by,
  (SELECT COUNT(*) FROM facts f WHERE f.person_id = p.id) AS fact_count,
  (SELECT COUNT(*) FROM note_people np WHERE np.person_id = p.id) AS note_count
FROM people p;

CREATE VIEW IF NOT EXISTS v_pending_review AS
SELECT
  f.id AS fact_id,
  f.person_id,
  TRIM(p.first_name || ' ' || COALESCE(p.last_name, '')) AS person_name,
  f.type,
  f.value,
  f.date,
  f.place,
  f.confidence,
  f.created_by,
  n.id AS note_id,
  n.title AS note_title,
  n.body AS note_body,
  n.source AS note_source
FROM facts f
JOIN people p ON p.id = f.person_id
LEFT JOIN fact_notes fn ON fn.fact_id = f.id
LEFT JOIN notes n ON n.id = fn.note_id
WHERE f.created_by = 'agent' AND f.confidence = 'proposed'
ORDER BY f.id DESC;
