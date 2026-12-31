-- What the list and AniList say about a title. The import may overwrite everything here.
CREATE TABLE titles (
  id INTEGER PRIMARY KEY,
  csv_title TEXT UNIQUE,                  -- name in the OglądajAnime export, NULL when added by hand
  mal INTEGER UNIQUE,
  anilist INTEGER,
  name_en TEXT,
  name_jp TEXT NOT NULL,
  name_native TEXT,
  other_names TEXT NOT NULL DEFAULT '[]', -- JSON, search only
  type TEXT NOT NULL,
  aired TEXT,                             -- 2021, 2021-04 or 2021-04-11
  studio TEXT,
  genres TEXT NOT NULL DEFAULT '[]',      -- JSON
  minutes INTEGER,                        -- length of one episode
  everyone INTEGER,                       -- average score on AniList, 1-100
  series INTEGER,                         -- the same number for all parts of one series
  cover TEXT,                             -- file name in /img/s, /img/m and /img/l
  color TEXT,                             -- main colour of the cover
  status TEXT NOT NULL CHECK (status IN ('watching', 'done', 'paused', 'dropped', 'planned')),
  csv_score INTEGER CHECK (csv_score BETWEEN 1 AND 10),
  seen INTEGER NOT NULL DEFAULT 0,
  episodes INTEGER NOT NULL DEFAULT 0     -- 0 when nobody knows yet
);

-- What I say about it. The import never touches scores and reviews.
CREATE TABLE notes (
  title INTEGER PRIMARY KEY REFERENCES titles(id) ON DELETE CASCADE,
  score INTEGER CHECK (score BETWEEN 1 AND 100),
  no_score INTEGER NOT NULL DEFAULT 0,
  mention INTEGER NOT NULL DEFAULT 0,     -- honorable mention
  place INTEGER,                          -- order among equal scores
  review TEXT,
  status TEXT,                            -- status and seen hold until the CSV brings something new for the title
  seen INTEGER
);

-- A character has one score, however many titles it is a favorite in.
CREATE TABLE characters (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  image TEXT UNIQUE,
  score INTEGER CHECK (score BETWEEN 1 AND 100)
);
CREATE TABLE favorite_characters (
  title INTEGER NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  character INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  place INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (title, character)
);
CREATE TABLE favorite_episodes (
  title INTEGER NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  number INTEGER NOT NULL,
  name TEXT,
  still TEXT,
  score INTEGER CHECK (score BETWEEN 1 AND 100),
  place INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (title, number)
);
