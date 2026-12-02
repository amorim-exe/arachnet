/**
 * Where saved projects live.
 *  - Supabase (Postgres) when SUPABASE_URL + SUPABASE_SECRET_KEY are set: durable, used in production.
 *  - SQLite file otherwise: zero-setup local development.
 */
import { createClient } from "@supabase/supabase-js";

export interface StoredProject { id: string; name: string; graph_data: unknown; created_at?: string }

export interface ProjectStore {
  kind: "supabase" | "sqlite";
  save(project: { id: string; name: string; graphData: unknown }): Promise<void>;
  get(id: string): Promise<StoredProject | null>;
}

export function supabaseStore(url: string, secretKey: string): ProjectStore {
  // The secret key bypasses Row Level Security, so it must only ever run on the server.
  const db = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return {
    kind: "supabase",
    async save({ id, name, graphData }) {
      const { error } = await db.from("projects")
        .upsert({ id, name, graph_data: graphData, updated_at: new Date().toISOString() });
      if (error) throw new Error(`Supabase save failed: ${error.message}`);
    },
    async get(id) {
      const { data, error } = await db.from("projects")
        .select("id, name, graph_data, created_at").eq("id", id).maybeSingle();
      if (error) throw new Error(`Supabase load failed: ${error.message}`);
      return data;
    },
  };
}

export async function sqliteStore(dbPath: string): Promise<ProjectStore> {
  // Imported lazily so deployments that use Supabase never load the native module.
  const { default: Database } = await import("better-sqlite3");
  const schema = `
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      graph_data TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`;
  let db;
  try {
    db = new Database(dbPath);
    db.exec(schema);
  } catch (e) {
    console.error(`Could not open ${dbPath}, falling back to in-memory database`, e);
    db = new Database(":memory:");
    db.exec(schema);
  }
  const insert = db.prepare("INSERT OR REPLACE INTO projects (id, name, graph_data) VALUES (?, ?, ?)");
  const select = db.prepare("SELECT * FROM projects WHERE id = ?");
  return {
    kind: "sqlite",
    async save({ id, name, graphData }) {
      insert.run(id, name, JSON.stringify(graphData));
    },
    async get(id) {
      const row = select.get(id) as any;
      return row ? { ...row, graph_data: JSON.parse(row.graph_data) } : null;
    },
  };
}

/** Picks Supabase when configured, SQLite otherwise. */
export async function createStore(sqlitePath: string): Promise<ProjectStore> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (url && key) return supabaseStore(url, key);
  if (url || key) console.warn("Set both SUPABASE_URL and SUPABASE_SECRET_KEY to use Supabase; using SQLite.");
  return sqliteStore(sqlitePath);
}
