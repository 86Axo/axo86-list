/** Copies of everything I wrote, kept in the same database. They undo a mistake; a downloaded one also survives losing the database. */
const TABLES = {
  titles: ['id', 'csv_title', 'mal', 'anilist', 'name_en', 'name_jp', 'name_native', 'other_names', 'type', 'aired', 'studio', 'genres', 'minutes', 'everyone', 'series', 'cover', 'color', 'status', 'csv_score', 'seen', 'episodes'],
  characters: ['id', 'name', 'image', 'score', 'anilist'],
  notes: ['title', 'score', 'no_score', 'mention', 'place', 'review', 'status', 'seen'],
  favorite_characters: ['title', 'character', 'place'],
  favorite_episodes: ['title', 'number', 'name', 'still', 'score', 'place'],
};
const all = Object.entries(TABLES), KEPT = 40;

/** Leaves no second copy when nothing changed since the last one. */
export const backUp = (db: D1Database, why: string, at = new Date().toISOString()) => [
  db.prepare(`INSERT INTO backups (at, why, body) SELECT ?1, ?2, b FROM (SELECT json_object(${all.map(([t, c]) => `'${t}', json((SELECT json_group_array(json_array(${c})) FROM ${t}))`)}) b) WHERE b IS NOT (SELECT body FROM backups ORDER BY at DESC LIMIT 1)`).bind(at, why),
  db.prepare('DELETE FROM backups WHERE at NOT IN (SELECT at FROM backups ORDER BY at DESC LIMIT ?)').bind(KEPT),
];
/** Puts everything back as it was. The present state is kept first. All of it happens, or none. */
export const restore = (db: D1Database, at: string, now: number) => [
  ...backUp(db, 'Before restoring').slice(0, 1),
  // Without this copy the next lines would only empty the tables, so its absence has to stop them
  db.prepare("INSERT INTO meta (name, value) VALUES ('restored', (SELECT at FROM backups WHERE at = ?1)) ON CONFLICT (name) DO UPDATE SET value = excluded.value").bind(at),
  db.prepare('DELETE FROM titles'), db.prepare('DELETE FROM characters'),
  ...all.map(([t, c]) => db.prepare(`INSERT INTO ${t} (${c}) SELECT ${c.map((_, i) => `value->>${i}`)} FROM json_each((SELECT body FROM backups WHERE at = ?1), '$.${t}')`).bind(at)),
  db.prepare('UPDATE titles SET version = ?').bind(now),
];
