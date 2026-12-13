import { DatabaseSync } from "node:sqlite";
import { migrate } from "./world.ts";
import type { World } from "./types.ts";

// The whole world is saved as one snapshot. Fine for a first version and a few hundred players;
// the plan is to move the entities to Postgres tables (the engine only sees the World object).
export class Store {
  db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec("create table if not exists snapshot (id integer primary key check (id = 1), json text not null, saved_at integer not null)");
  }
  load(): World | null {
    const row = this.db.prepare("select json from snapshot where id = 1").get() as { json: string } | undefined;
    return row ? migrate(JSON.parse(row.json) as World) : null;
  }
  save(world: World): void {
    this.db
      .prepare("insert into snapshot (id, json, saved_at) values (1, ?, ?) on conflict(id) do update set json = excluded.json, saved_at = excluded.saved_at")
      .run(JSON.stringify(world), Date.now());
  }
  close(): void {
    this.db.close();
  }
}
