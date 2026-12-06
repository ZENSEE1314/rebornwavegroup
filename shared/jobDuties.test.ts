import test from "node:test";
import assert from "node:assert/strict";
import { dutiesForRole } from "./jobDuties";

test("should list cashier duties for a Cashier", () => assert.match(dutiesForRole("Cashier", "en"), /till/));
test("should find the same job by its Chinese name", () => assert.match(dutiesForRole("收银员", "zh"), /收银机/));
test("should find the same job by its Indonesian name", () => assert.match(dutiesForRole("Kasir", "id"), /kasir/i));
test("should give security duties for a Security Guard", () => assert.match(dutiesForRole("Security Guard", "en"), /entrance/));
test("should not turn a kitchen cleaner into a cook", () => assert.match(dutiesForRole("Kitchen Cleaner", "en"), /toilets/));
test("should give a general list for an unknown job", () => assert.match(dutiesForRole("Mascot", "en"), /manager assigns/));
test("should write every line as a dash list", () => assert.ok(dutiesForRole("Waiter", "id").split("\n").every((line) => line.startsWith("- "))));
