import { describe, expect, test } from "bun:test";
import { clientErrorMessage, formatClientErrorDetail, isNetworkLoadFailure } from "./clientError";

describe("client network errors", () => {
  test("Safari Load failed is a network failure, not a server error", () => {
    expect(isNetworkLoadFailure("Load failed")).toBe(true);
    expect(isNetworkLoadFailure("Failed to fetch")).toBe(true);
    expect(isNetworkLoadFailure("500: boom")).toBe(false);
    expect(clientErrorMessage("Load failed")).toContain("no answer");
  });
  test("detail keeps endpoint context fields, clipped", () => {
    const s = formatClientErrorDetail({ agent: "iPhone Safari", errorName: "TypeError", online: true, visibility: "visible", durationMs: 1234.6, payloadBytes: 88, occurredAt: "2026-12-28T16:46:00.000Z" });
    const d = JSON.parse(s);
    expect(d.durationMs).toBe(1235);
    expect(d.online).toBe(true);
    expect(d.occurredAt).toContain("2026-12-28");
  });
});
