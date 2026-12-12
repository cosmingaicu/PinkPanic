import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";
import { runMigrations } from "./migrations";

export type Role = "participant" | "operator" | "show-director" | "crew";

export interface FestivalEvent<TPayload = Record<string, unknown>> {
  eventId: string;
  type: string;
  occurredAt: string;
  festivalId: string;
  schemaVersion: number;
  simulated: boolean;
  payload: TPayload;
}

export interface DemoState {
  festivalId: string;
  routeVersion: number;
  closedEdges: string[];
  incidents: Array<Record<string, unknown>>;
  sosRequests: Array<Record<string, unknown>>;
  submissions: Array<Record<string, unknown>>;
  currentShow: Record<string, unknown> | null;
  recentEvents: FestivalEvent[];
}

/** Câmpurile pe care modulele le pot modifica; restul sunt gestionate de core. */
export type DemoStatePatch = Partial<
  Omit<DemoState, "festivalId" | "recentEvents">
>;

/**
 * Înregistrări JSON salvate pe disc, pe id. get/list întorc copii:
 * o modificare se păstrează doar după set().
 */
export interface Collection<T = Record<string, unknown>> {
  get: (id: string) => T | undefined;
  list: () => T[];
  set: (id: string, value: T) => void;
  delete: (id: string) => boolean;
}

export interface SharedDb {
  getState: () => DemoState;
  /** Înlocuiește câmpurile primite. Apelați înainte de eventBus.publish(). */
  updateState: (patch: DemoStatePatch) => DemoState;
  resetDemoState: () => DemoState;
  appendEvent: (event: FestivalEvent) => void;
  collection: <T = Record<string, unknown>>(name: string) => Collection<T>;
  close: () => void;
}

const MAX_EVENTS = 100;

function createSeedState(): Required<DemoStatePatch> {
  return {
    routeVersion: 1,
    closedEdges: [],
    incidents: [],
    sosRequests: [],
    submissions: [],
    currentShow: null,
  };
}

/** dbPath: calea fișierului SQLite sau ":memory:" (teste). */
export function createSharedDb(festivalId: string, dbPath: string): SharedDb {
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }
  const sql = new DatabaseSync(dbPath);
  runMigrations(sql);

  const parse = (row: unknown) => JSON.parse((row as { value: string }).value);

  const selectState = sql.prepare("SELECT key, value FROM demo_state");
  const upsertState = sql.prepare(
    `INSERT INTO demo_state (key, value) VALUES (?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value`
  );
  const selectEvents = sql.prepare("SELECT value FROM events ORDER BY seq");
  const insertEvent = sql.prepare(
    "INSERT OR IGNORE INTO events (event_id, value) VALUES (?, ?)"
  );
  const trimEvents = sql.prepare(
    "DELETE FROM events WHERE seq <= (SELECT MAX(seq) FROM events) - ?"
  );
  const selectRecord = sql.prepare(
    "SELECT value FROM records WHERE collection = ? AND id = ?"
  );
  const selectRecords = sql.prepare(
    "SELECT value FROM records WHERE collection = ? ORDER BY rowid"
  );
  const upsertRecord = sql.prepare(
    `INSERT INTO records (collection, id, value) VALUES (?, ?, ?)
     ON CONFLICT (collection, id) DO UPDATE SET value = excluded.value`
  );
  const deleteRecord = sql.prepare(
    "DELETE FROM records WHERE collection = ? AND id = ?"
  );

  const transaction = (work: () => void) => {
    sql.exec("BEGIN");
    try {
      work();
      sql.exec("COMMIT");
    } catch (err) {
      sql.exec("ROLLBACK");
      throw err;
    }
  };

  const getState = (): DemoState => {
    const saved = Object.fromEntries(
      selectState.all().map((row) => [String(row.key), parse(row)])
    );
    return {
      ...createSeedState(),
      ...saved,
      festivalId,
      recentEvents: selectEvents.all().map(parse),
    };
  };

  return {
    getState,
    updateState: (patch) => {
      transaction(() => {
        for (const [key, value] of Object.entries(patch)) {
          if (value !== undefined) upsertState.run(key, JSON.stringify(value));
        }
      });
      return getState();
    },
    resetDemoState: () => {
      transaction(() => {
        sql.exec(
          "DELETE FROM demo_state; DELETE FROM records; DELETE FROM events;"
        );
      });
      return getState();
    },
    appendEvent: (event) => {
      transaction(() => {
        insertEvent.run(event.eventId, JSON.stringify(event));
        trimEvents.run(MAX_EVENTS);
      });
    },
    collection: <T>(name: string): Collection<T> => ({
      get: (id) => {
        const row = selectRecord.get(name, id);
        return row ? (parse(row) as T) : undefined;
      },
      list: () => selectRecords.all(name).map(parse) as T[],
      set: (id, value) => {
        upsertRecord.run(name, id, JSON.stringify(value));
      },
      delete: (id) => deleteRecord.run(name, id).changes > 0,
    }),
    close: () => sql.close(),
  };
}
