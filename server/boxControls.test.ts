import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { BoxControlQueue, isBoxControl, isBoxSongId, extraCopies } from "./boxControls";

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
