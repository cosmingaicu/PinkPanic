import type { DatabaseSync } from "node:sqlite";

/**
 * Rulează o singură dată fiecare, în ordine. Nu modificați o migrație deja
 * publicată: adăugați una nouă la final.
 */
const migrations: string[] = [
  `CREATE TABLE demo_state (
     key   TEXT PRIMARY KEY,
     value TEXT NOT NULL
   );
   CREATE TABLE records (
     collection TEXT NOT NULL,
     id         TEXT NOT NULL,
     value      TEXT NOT NULL,
     PRIMARY KEY (collection, id)
   );
   CREATE TABLE events (
     seq      INTEGER PRIMARY KEY AUTOINCREMENT,
     event_id TEXT NOT NULL UNIQUE,
     value    TEXT NOT NULL
   );`,
];

export function runMigrations(sql: DatabaseSync): void {
  const row = sql.prepare("PRAGMA user_version").get();
  const current = Number(row?.user_version ?? 0);

  for (let version = current; version < migrations.length; version++) {
    sql.exec("BEGIN");
    try {
      sql.exec(migrations[version]);
      sql.exec(`PRAGMA user_version = ${version + 1}`);
      sql.exec("COMMIT");
    } catch (err) {
      sql.exec("ROLLBACK");
      throw err;
    }
  }
}
