import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { saysNoEmail } from "./noEmail";

const missed = (replies: string[], expected: boolean) => replies.filter((reply) => saysNoEmail(reply) !== expected);

describe("a reply to the email question that says there is no email", () => {
  it("should be understood in English", () => {
    assert.deepEqual(missed(["Don't have email", "Don’t have email", "no email", "I don't have an email", "dun have email", "I do not have", "skip", "Put skip"], true), []);
  });

  it("should be understood in Indonesian and Chinese", () => {
    assert.deepEqual(missed(["tidak punya email", "gak ada email kak", "saya tidak punya", "email saya gak ada", "没有邮箱", "我没有"], true), []);
  });

  it("should not take other messages for it", () => {
    assert.deepEqual(missed(["Batam???", "yes", "john@example.com", "no email yet, use john@example.com", "what is the email for"], false), []);
  });
});
