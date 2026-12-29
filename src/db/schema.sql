PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS people (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT,
  birth_date TEXT,
  death_date TEXT,
  bio TEXT,
  photo_path TEXT,
  gender TEXT CHECK (gender IN ('male', 'female', 'other') OR gender IS NULL),
  external_id TEXT,
  created_by TEXT DEFAULT 'user' CHECK (created_by IN ('user', 'agent')),
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS parent_child (
  assessment TEXT,
  confidence TEXT DEFAULT 'unverified' CHECK(confidence IN ('unverified','likely','verified')),
  parent_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  child_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  type TEXT DEFAULT 'biological' CHECK (type IN ('unspecified', 'biological', 'adoptive', 'step')),
  created_by TEXT DEFAULT 'user' CHECK (created_by IN ('user', 'agent')),
  created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (parent_id, child_id),
  CHECK (parent_id != child_id)
);

CREATE TABLE IF NOT EXISTS siblings (
  assessment TEXT,
  confidence TEXT DEFAULT 'unverified' CHECK(confidence IN ('unverified','likely','verified')),
  person_a_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  person_b_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL DEFAULT 'user' CHECK (created_by IN ('user', 'agent')),
  created_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (person_a_id, person_b_id),
  CHECK (person_a_id < person_b_id)
);
CREATE INDEX IF NOT EXISTS idx_siblings_person_b ON siblings(person_b_id);

CREATE TABLE IF NOT EXISTS partnerships (
  assessment TEXT,
  confidence TEXT DEFAULT 'unverified' CHECK(confidence IN ('unverified','likely','verified')),
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_a_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  person_b_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  type TEXT DEFAULT 'married' CHECK (type IN ('married', 'partner', 'divorced')),
  start_date TEXT,
  end_date TEXT,
  created_by TEXT DEFAULT 'user' CHECK (created_by IN ('user', 'agent')),
  created_at TEXT DEFAULT (datetime('now')),
  CHECK (person_a_id < person_b_id)
);

-- At most one row: which person is the one using Kin ("This is me").
CREATE TABLE IF NOT EXISTS self (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT,
  body TEXT NOT NULL,
  source TEXT,
  category TEXT CHECK (category IN ('source', 'memory')),
  created_by TEXT NOT NULL DEFAULT 'user' CHECK (created_by IN ('user', 'agent')),
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS research_briefs (
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','history')),
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS research_brief_people (
  brief_id INTEGER NOT NULL REFERENCES research_briefs(id) ON DELETE CASCADE,
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  PRIMARY KEY (brief_id, person_id)
);
CREATE INDEX IF NOT EXISTS idx_research_brief_people_person_id ON research_brief_people(person_id);
CREATE INDEX IF NOT EXISTS idx_research_briefs_updated ON research_briefs(updated_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS attachments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brief_id INTEGER REFERENCES research_briefs(id) ON DELETE CASCADE,
  note_id INTEGER REFERENCES notes(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  original_name TEXT NOT NULL,
  issue TEXT,
  CHECK ((note_id IS NULL) <> (brief_id IS NULL)),
  UNIQUE (note_id, file_path)
);
CREATE INDEX IF NOT EXISTS idx_attachments_note_id ON attachments(note_id);

CREATE TABLE IF NOT EXISTS facts (
  assessment TEXT,
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  value TEXT NOT NULL,
  date TEXT,
  place TEXT,
  confidence TEXT DEFAULT 'unverified' CHECK (confidence IN ('unverified', 'likely', 'verified')),
  created_by TEXT DEFAULT 'user' CHECK (created_by IN ('user', 'agent')),
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS note_people (
  note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  PRIMARY KEY (note_id, person_id)
);

-- Each source belongs to exactly one stored relationship, not to inferred siblings.
CREATE TABLE IF NOT EXISTS relationship_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  explanation TEXT,
  parent_id INTEGER,
  child_id INTEGER,
  partnership_id INTEGER REFERENCES partnerships(id) ON DELETE CASCADE,
  sibling_a_id INTEGER,
  sibling_b_id INTEGER,
  FOREIGN KEY (parent_id, child_id) REFERENCES parent_child(parent_id, child_id) ON DELETE CASCADE,
  FOREIGN KEY (sibling_a_id, sibling_b_id) REFERENCES siblings(person_a_id, person_b_id) ON DELETE CASCADE,
  CHECK ((parent_id IS NULL) = (child_id IS NULL)),
  CHECK ((sibling_a_id IS NULL) = (sibling_b_id IS NULL)),
  CHECK ((parent_id IS NOT NULL) + (partnership_id IS NOT NULL) + (sibling_a_id IS NOT NULL) = 1),
  UNIQUE (parent_id, child_id, note_id),
  UNIQUE (partnership_id, note_id),
  UNIQUE (sibling_a_id, sibling_b_id, note_id)
);
CREATE INDEX IF NOT EXISTS idx_relationship_notes_note_id ON relationship_notes(note_id);

CREATE TABLE IF NOT EXISTS fact_notes (
  fact_id INTEGER NOT NULL REFERENCES facts(id) ON DELETE CASCADE,
  note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  PRIMARY KEY (fact_id, note_id)
);

-- Secondary indexes for foreign-key lookups and hot queries
CREATE INDEX IF NOT EXISTS idx_facts_person_id ON facts(person_id);
CREATE INDEX IF NOT EXISTS idx_note_people_person_id ON note_people(person_id);
CREATE INDEX IF NOT EXISTS idx_parent_child_child_id ON parent_child(child_id);
CREATE INDEX IF NOT EXISTS idx_partnerships_person_a ON partnerships(person_a_id);
CREATE INDEX IF NOT EXISTS idx_partnerships_person_b ON partnerships(person_b_id);
CREATE INDEX IF NOT EXISTS idx_notes_created ON notes(created_at DESC, id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_people_slug ON people(slug);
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

-- FTS5 virtual table for full-text search over research briefs
CREATE VIRTUAL TABLE IF NOT EXISTS research_briefs_fts USING fts5(
  title,
  body,
  content='research_briefs',
  content_rowid='id'
);

CREATE TRIGGER IF NOT EXISTS research_briefs_ai AFTER INSERT ON research_briefs BEGIN
  INSERT INTO research_briefs_fts(rowid, title, body)
  VALUES (new.id, new.title, new.body);
END;

CREATE TRIGGER IF NOT EXISTS research_briefs_ad AFTER DELETE ON research_briefs BEGIN
  INSERT INTO research_briefs_fts(research_briefs_fts, rowid, title, body)
  VALUES ('delete', old.id, old.title, old.body);
END;

CREATE TRIGGER IF NOT EXISTS research_briefs_au AFTER UPDATE ON research_briefs BEGIN
  INSERT INTO research_briefs_fts(research_briefs_fts, rowid, title, body)
  VALUES ('delete', old.id, old.title, old.body);
  INSERT INTO research_briefs_fts(rowid, title, body)
  VALUES (new.id, new.title, new.body);
END;

-- Views
CREATE VIEW IF NOT EXISTS v_person_profile AS
SELECT
  p.id,
  p.slug,
  p.first_name,
  p.last_name,
  p.birth_date,
  p.death_date,
  p.bio,
  p.photo_path,
  p.gender,
  p.external_id,
  p.created_by,
  p.created_at,
  p.updated_at,
  (SELECT COUNT(*) FROM facts f WHERE f.person_id = p.id) AS fact_count,
  (SELECT COUNT(*) FROM note_people np WHERE np.person_id = p.id) AS note_count
FROM people p;

-- A note describes the observation. Its citation identifies the exact part
-- of a work used, shared by all facts and family links citing that note.
CREATE TABLE IF NOT EXISTS sources (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  publication TEXT NOT NULL DEFAULT '',
  UNIQUE(title,author,publication)
);
CREATE TABLE IF NOT EXISTS citations (
  note_id INTEGER PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
  source_id INTEGER NOT NULL REFERENCES sources(id),
  locator TEXT, url TEXT, accessed TEXT, identifier TEXT, kind TEXT
);
CREATE TABLE IF NOT EXISTS imports (
  digest TEXT PRIMARY KEY,
  original TEXT NOT NULL,
  imported_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS external_ids (
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  digest TEXT NOT NULL REFERENCES imports(digest),
  xref TEXT NOT NULL,
  PRIMARY KEY(digest,xref)
);
CREATE TABLE IF NOT EXISTS record_history (
  id INTEGER PRIMARY KEY,
  note_id INTEGER REFERENCES notes(id) ON DELETE CASCADE,
  brief_id INTEGER REFERENCES research_briefs(id) ON DELETE CASCADE,
  original_id TEXT UNIQUE, legacy_note INTEGER UNIQUE, linked_body TEXT, title TEXT, body TEXT NOT NULL, source TEXT, recorded TEXT,
  CHECK ((note_id IS NULL) <> (brief_id IS NULL))
);
CREATE INDEX IF NOT EXISTS history_note ON record_history(note_id);
CREATE INDEX IF NOT EXISTS history_brief ON record_history(brief_id);

CREATE VIRTUAL TABLE IF NOT EXISTS record_history_fts USING fts5(
  title,
  body,
  source,
  content='record_history',
  content_rowid='id'
);

CREATE TRIGGER IF NOT EXISTS record_history_ai AFTER INSERT ON record_history BEGIN
  INSERT INTO record_history_fts(rowid, title, body, source)
  VALUES (new.id, new.title, new.body, new.source);
END;

CREATE TRIGGER IF NOT EXISTS record_history_ad AFTER DELETE ON record_history BEGIN
  INSERT INTO record_history_fts(record_history_fts, rowid, title, body, source)
  VALUES ('delete', old.id, old.title, old.body, old.source);
END;

CREATE TRIGGER IF NOT EXISTS record_history_au AFTER UPDATE ON record_history BEGIN
  INSERT INTO record_history_fts(record_history_fts, rowid, title, body, source)
  VALUES ('delete', old.id, old.title, old.body, old.source);
  INSERT INTO record_history_fts(rowid, title, body, source)
  VALUES (new.id, new.title, new.body, new.source);
END;

CREATE TABLE IF NOT EXISTS person_aliases (
  slug TEXT PRIMARY KEY,
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_attachments_brief ON attachments(brief_id);
