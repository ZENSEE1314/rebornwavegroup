import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");

describe("opening a staff page while signed out", () => {
  it("should ask for a login on the pages the venue computers start on", () => {
    const list = /const STAFF_PAGES = \[([^\]]*)\]/.exec(app)?.[1] ?? "";
    assert.deepEqual(["/pos", "/kitchen", "/reborn-admin"].filter((page) => !list.includes(`"${page}"`)), []);
  });

  it("should send those pages to the login", () => {
    assert.ok(app.includes("...STAFF_PAGES].map((p) => <Route key={p} path={p} component={LoginFirst} />)"));
  });
});
