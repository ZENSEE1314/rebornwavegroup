import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesAccountQuery, itemNamesText, normalizeSearchText } from "./accountSearch.ts";

test("finds a sale by an item inside it", () => {
  const sale = ["POS sale · Bill TMY35U6OX · Table V4", 745500, itemNamesText(["Bintang Beer", "Fried Rice", "Bintang Beer"])];
  assert.equal(matchesAccountQuery(sale, "Bintang"), true);
  assert.equal(matchesAccountQuery(sale, "fried rice"), true);
  assert.equal(matchesAccountQuery(sale, "bintang v4"), true); // item + table together
  assert.equal(matchesAccountQuery(sale, "cola"), false);
});

test("keeps name, invoice and amount search working", () => {
  const line = ["Supplier ABC", "INV-123", 241500, "Bintang Beer"];
  assert.equal(matchesAccountQuery(line, "abc"), true);
  assert.equal(matchesAccountQuery(line, "inv-123"), true);
  assert.equal(matchesAccountQuery(line, "241500"), true);
  assert.equal(matchesAccountQuery(line, ""), true);
});

test("case, accents and Chinese names", () => {
  assert.equal(matchesAccountQuery(["Café Latte"], "cafe"), true);
  assert.equal(matchesAccountQuery(["女人的选择 啤酒"], "啤酒"), true);
  assert.equal(normalizeSearchText("Café"), "cafe");
});

test("item names are deduplicated", () => {
  assert.equal(itemNamesText(["Beer", "beer", " Rice ", "", null, undefined]), "Beer · Rice");
});
