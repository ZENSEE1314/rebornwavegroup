import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { BoxControlQueue, PressDedupe, VocalPressClaim, desiredVocal, isBoxControl, isBoxSongId, extraCopies } from "./boxControls";

describe("BoxControlQueue", () => {
  it("should hand the pressed buttons to the bridge in order", () => {
    const queue = new BoxControlQueue();
    queue.push("1", "musicUp"); queue.push("1", "mute");
    assert.deepEqual(queue.take("1"), ["Music_up", "Mute"]);
  });
  it("should hand each press over once", () => {
    const queue = new BoxControlQueue();
    queue.push("1", "pause");
    queue.take("1");
    assert.deepEqual(queue.take("1"), []);
  });
  it("should keep one company's presses apart from another's", () => {
    const queue = new BoxControlQueue();
    queue.push("1", "micUp");
    assert.deepEqual(queue.take("2"), []);
  });
  it("should stop collecting when the bridge is not taking them", () => {
    const queue = new BoxControlQueue();
    for (let i = 0; i < 20; i++) queue.push("1", "micUp");
    assert.equal(queue.push("1", "micUp"), false);
  });
  it("should drop a press that nobody collected for a minute", () => {
    const queue = new BoxControlQueue();
    queue.push("1", "musicDown", 1000);
    assert.deepEqual(queue.take("1", 1000 + 61_000), []);
  });
  it("should keep a press collected within the minute", () => {
    const queue = new BoxControlQueue();
    queue.push("1", "musicDown", 1000);
    assert.deepEqual(queue.take("1", 1000 + 30_000), ["Music_down"]);
  });
  it("should only know the listed buttons", () => {
    assert.equal(isBoxControl("voice"), true);
    assert.equal(isBoxControl("repeat"), true);
    assert.equal(isBoxControl("Skip"), false);
    assert.equal(isBoxControl("toString"), false);
  });
});

describe("BoxControlQueue songs of the box", () => {
  it("should hand a song command with the box's number for that song", () => {
    const queue = new BoxControlQueue();
    queue.pushSong("1", "next", "17");
    assert.deepEqual(queue.take("1"), ["Pro2:17"]);
  });
  it("should accept only plain song numbers", () => {
    assert.equal(isBoxSongId("17"), true);
    assert.equal(isBoxSongId("1;2"), false);
  });
});

describe("BoxControlQueue order", () => {
  it("should hand the staff's order of the waiting songs to the bridge", () => {
    const queue = new BoxControlQueue();
    queue.pushOrder("1", ["9", "4"]);
    assert.deepEqual(queue.take("1"), ["Order:9,4"]);
  });
});

describe("extraCopies", () => {
  const song = (id: string, title: string, app = false) => ({ id, title, artist: "A", app });

  it("should take off the later copies of a song, the playing one staying", () => {
    assert.deepEqual(extraCopies([song("1", "x"), song("2", "x"), song("3", "y"), song("4", "y")]), ["2", "4"]);
  });
  it("should keep the app's own copy among the waiting ones", () => {
    assert.deepEqual(extraCopies([song("1", "z"), song("2", "x"), song("3", "x", true)]), ["2"]);
  });
  it("should ask to remove a waiting copy only once", () => {
    const queue = new BoxControlQueue();
    queue.pushSong("1", "remove", "7"); queue.pushSong("1", "remove", "7");
    assert.deepEqual(queue.take("1"), ["Del1:7"]);
  });
});

describe("one Analog tap = one press", () => {
  it("should not queue the voice toggle twice while the first press is waiting", () => {
    const queue = new BoxControlQueue();
    queue.push("1", "voice"); queue.push("1", "voice");
    assert.deepEqual(queue.take("1"), ["MuOr"]);
  });
  it("should still stack volume steps", () => {
    const queue = new BoxControlQueue();
    queue.push("1", "musicUp"); queue.push("1", "musicUp");
    assert.deepEqual(queue.take("1"), ["Music_up", "Music_up"]);
  });
  it("should treat an explicit desired voice as set-state, not a flip", () => {
    assert.equal(desiredVocal("karaoke", "original"), "original");
    assert.equal(desiredVocal("original", "original"), "original"); // asking again changes nothing
    assert.equal(desiredVocal("original", undefined), "karaoke"); // old blind press still flips
    assert.equal(desiredVocal("karaoke", "junk"), "original");
  });
  it("should accept a command id once, however often it is retried", () => {
    const dedupe = new PressDedupe();
    assert.equal(dedupe.claim("1:user", "tap-1", 1000), true);
    assert.equal(dedupe.claim("1:user", "tap-1", 1500), false);
    assert.equal(dedupe.claim("1:user", "tap-2", 1600), true);
    assert.equal(dedupe.claim("1:user", undefined, 1700), true);
    assert.equal(dedupe.claim("1:user", "tap-1", 1000 + 61_000), true); // long after: a new tap may reuse nothing, TTL only bounds memory
  });
  it("should let only one bridge press the voice button for one change", () => {
    const claim = new VocalPressClaim();
    assert.equal(claim.claim("1", 7, "original", "bridge-a", 1000), true);  // bridge A presses
    assert.equal(claim.claim("1", 7, "original", "bridge-a", 1500), true);  // A re-asks after a retry: still A
    assert.equal(claim.claim("1", 7, "original", "bridge-b", 2000), false); // bridge B stands down
    assert.equal(claim.claim("1", 7, "karaoke", "bridge-b", 3000), true);   // flipped back: new change
    assert.equal(claim.claim("1", 8, "original", "bridge-b", 3000), true);  // next song
    assert.equal(claim.claim("1", 7, "original", "bridge-b", 1000 + 16_000), true); // claim window over
  });
});

describe("VocalFlipGuard + BridgeRegistry", () => {
  it("should ignore a blind Analog flip double-sent inside 3 s", async () => {
    const { VocalFlipGuard } = await import("./boxControls");
    const guard = new VocalFlipGuard();
    assert.equal(guard.claim("1", 7, 100000), true);
    assert.equal(guard.claim("1", 7, 100800), false); // same tap again: must not flip back
    assert.equal(guard.claim("1", 8, 100800), true); // next song
    assert.equal(guard.claim("1", 7, 100000 + 3001), true); // a real later press
  });
  it("should count live bridge copies by id, host and version", async () => {
    const { BridgeRegistry } = await import("./boxControls");
    const reg = new BridgeRegistry();
    reg.note("1", "a", "POS-PC", "2", 1000);
    reg.note("1", "a", "POS-PC", "2", 2000); // same copy calling again
    assert.equal(reg.list("1", 3000).length, 1);
    reg.note("1", "b", "BOX-APP", "2", 3000); // second copy: the double-order cause, now visible
    assert.deepEqual(reg.list("1", 4000).map((b) => b.host), ["POS-PC", "BOX-APP"]);
    assert.equal(reg.list("1", 3000 + 121_000).length, 0); // gone quiet: no longer counted
    reg.note("1", "", "X", "2", 5000); // old bridge without id: not counted, never crashes
    assert.equal(reg.list("2", 5000).length, 0);
  });
});
