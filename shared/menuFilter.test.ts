import { test } from "node:test";
import assert from "node:assert/strict";
import { filterMenuItems, menuCategories, menuFilterActive, MENU_PACKAGES, MENU_RECOMMENDED } from "./menuFilter.ts";

const items = [
  { id: 1, name: "Tiger Beer", category: "Beer", stock: 24 },
  { id: 2, name: "青岛啤酒", category: "Beer", stock: 0, soldOut: true },
  { id: 3, name: "Chicken Wings", category: "Food", stock: 5 },
  { id: 4, name: "Café Latte", category: "Coffee", stock: 3 },
  { id: 5, name: "Beer Bucket x6", category: "Beer", stock: 10, recommended: true },
  { id: 6, name: "Spa Package x10", category: "Packages", stock: 0, packageKind: "uses" },
  { id: 7, name: "Singer Request", category: "Service", stock: 0, isService: true },
];
const ids = (list: typeof items) => list.map((i) => i.id);

test("search matches name partially, case-insensitively", () => {
  assert.deepEqual(ids(filterMenuItems(items, { query: "tiger" })), [1]);
  assert.deepEqual(ids(filterMenuItems(items, { query: "BEER" })), [1, 2, 5]);
});

test("search matches category and Chinese names, ignores diacritics", () => {
  assert.deepEqual(ids(filterMenuItems(items, { query: "food" })), [3]);
  assert.deepEqual(ids(filterMenuItems(items, { query: "青岛" })), [2]);
  assert.deepEqual(ids(filterMenuItems(items, { query: "cafe" })), [4]);
});

test("every typed word must match", () => {
  assert.deepEqual(ids(filterMenuItems(items, { query: "beer bucket" })), [5]);
  assert.deepEqual(ids(filterMenuItems(items, { query: "beer wings" })), []);
});

test("category filter, packages kept in their own group", () => {
  assert.deepEqual(ids(filterMenuItems(items, { category: "Beer" })), [1, 2, 5]);
  assert.deepEqual(ids(filterMenuItems(items, { category: MENU_PACKAGES })), [6]);
  assert.deepEqual(ids(filterMenuItems(items, { category: MENU_RECOMMENDED })), [5]);
});

test("in-stock only hides sold out, keeps packages and services", () => {
  assert.deepEqual(ids(filterMenuItems(items, { inStockOnly: true })), [1, 3, 4, 5, 6, 7]);
});

test("search + category + stock combine (AND), empty when nothing matches", () => {
  assert.deepEqual(ids(filterMenuItems(items, { query: "beer", category: "Beer", inStockOnly: true })), [1, 5]);
  assert.deepEqual(ids(filterMenuItems(items, { query: "zzz" })), []);
  assert.deepEqual(ids(filterMenuItems(items, {})), [1, 2, 3, 4, 5, 6, 7]);
});

test("categories in menu order, active flag", () => {
  assert.deepEqual(menuCategories(items), ["Beer", "Food", "Coffee", "Service"]);
  assert.equal(menuFilterActive({}), false);
  assert.equal(menuFilterActive({ query: "  " }), false);
  assert.equal(menuFilterActive({ inStockOnly: true }), true);
});
