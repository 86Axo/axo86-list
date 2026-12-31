-- The time of the last change. A save names the version it was made on, so an old tab cannot overwrite a newer change.
ALTER TABLE titles ADD COLUMN version INTEGER NOT NULL DEFAULT 0;

-- The character's own number on AniList: picking the same person in another title finds the one already scored.
ALTER TABLE characters ADD COLUMN anilist INTEGER;
UPDATE characters SET anilist = CAST(image AS INTEGER) WHERE image NOT GLOB '*[^0-9]*';
CREATE UNIQUE INDEX characters_anilist ON characters(anilist);

-- Pictures added in the panel. Those from the first import are files in /img.
CREATE TABLE pictures (
  name TEXT NOT NULL,                     -- p-..., the same for all sizes of one cover
  size TEXT NOT NULL,
  type TEXT NOT NULL,
  body BLOB NOT NULL,
  PRIMARY KEY (name, size)
);
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,                    -- hash of the token in the cookie
  started INTEGER NOT NULL,
  until INTEGER NOT NULL
);
CREATE TABLE backups (
  at TEXT PRIMARY KEY,
  why TEXT NOT NULL,
  body TEXT NOT NULL                      -- JSON: all titles, notes and favorites
);
CREATE TABLE meta (name TEXT PRIMARY KEY, value TEXT NOT NULL);
