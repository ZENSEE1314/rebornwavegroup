import test from "node:test";
import assert from "node:assert/strict";
import { activeFestival } from "./festivals";

const on = (year: number, month: number, day: number, currency?: string) => activeFestival(new Date(year, month - 1, day), currency);

test("should be Christmas on 25 December", () => assert.equal(on(2026, 12, 25), "christmas"));
test("should be Christmas on 1 December", () => assert.equal(on(2026, 12, 1), "christmas"));
test("should switch to New Year on 1 January", () => assert.equal(on(2027, 1, 1), "newyear"));
test("should still be New Year on 3 January", () => assert.equal(on(2027, 1, 3), "newyear"));
test("should lead up to Chinese New Year from 4 January", () => assert.equal(on(2027, 1, 4), "cnylead"));
test("should be Chinese New Year in the new year week (8 Feb 2027)", () => assert.equal(on(2027, 2, 8), "cny"));
test("should be Chinese New Year on 17 Feb 2026", () => assert.equal(on(2026, 2, 17), "cny"));
test("should still be Chinese New Year on Lantern Festival 20 Feb 2027", () => assert.equal(on(2027, 2, 20), "cny"));
test("should be Valentine on 14 February when Chinese New Year is not on", () => assert.equal(on(2028, 2, 14), "valentine"));
test("should be Ramadan in early March 2026", () => assert.equal(on(2026, 3, 8), "ramadan"));
test("should be Eid al-Fitr on 21 March 2026", () => assert.equal(on(2026, 3, 21), "eidfitr"));
test("should be Eid al-Adha on 27 May 2026", () => assert.equal(on(2026, 5, 27), "eidadha"));
test("should be Dragon Boat on 19 June 2026", () => assert.equal(on(2026, 6, 19), "dragonboat"));
test("should be Mid-Autumn on 25 September 2026", () => assert.equal(on(2026, 9, 25), "midautumn"));
test("should be Halloween on 31 October", () => assert.equal(on(2026, 10, 31), "halloween"));
test("should be Deepavali on 8 November 2026", () => assert.equal(on(2026, 11, 8), "deepavali"));
test("should be Easter on 5 April 2026", () => assert.equal(on(2026, 4, 5), "easter"));
test("should be Indonesian Independence Day for an Indonesian company on 17 August", () => assert.equal(on(2026, 8, 17, "IDR"), "indonesia"));
test("should be National Day for a Singapore company on 9 August", () => assert.equal(on(2026, 8, 9, "SGD"), "singapore"));
test("should not show another country national day", () => assert.equal(on(2026, 8, 9, "IDR"), null));
test("should be Merdeka for a Malaysian company on 31 August", () => assert.equal(on(2026, 8, 31, "MYR"), "malaysia"));
test("should be no festival on an ordinary day", () => assert.equal(on(2026, 6, 5), null));
test("should show no national day for a currency with no country", () => assert.equal(on(2026, 8, 17, "USD"), null));
