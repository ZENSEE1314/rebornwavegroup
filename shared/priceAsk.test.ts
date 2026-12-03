import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { asksPrice } from "./priceAsk";

describe("a member asking about prices", () => {
  it("should see a plain how much as a price question", () => {
    assert.equal(asksPrice("How much"), true);
  });

  it("should see harga and berapa in Bahasa as price questions", () => {
    assert.deepEqual(["Harganya berapa kak?", "berapa ya"].map(asksPrice), [true, true]);
  });

  it("should see 多少钱 as a price question", () => {
    assert.equal(asksPrice("包厢多少钱？"), true);
  });

  it("should not take the time or the number of people as a price question", () => {
    assert.deepEqual(["jam berapa buka", "how much people can sit", "book a table"].map(asksPrice), [false, false, false]);
  });
});
