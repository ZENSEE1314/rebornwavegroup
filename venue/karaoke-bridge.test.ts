import { describe, it } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error plain .mjs program
import { createBridge, turnOrder, exactSong, findBox, isBox, parseJsonp, pickSong, singerNames, claimBridgeLock, LOCK_FILE } from "./karaoke-bridge.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Answers shaped like the real box: JSONP, and the song list is a JSON string inside.
const songList = JSON.stringify([
  { cLOUD: 1, sINGER: "Love  Cloud Singer", sONGBM: "999", sONGNAME: "Love" },
  { cLOUD: 0, sINGER: "Love  Beyond", sONGBM: "10014714", sONGNAME: "Love(Concert)(T.I)" },
  { cLOUD: 0, sINGER: "Love  张学友", sONGBM: "10014728", sONGNAME: "Love(T.I)" },
  { cLOUD: 0, sINGER: "Other  Someone", sONGBM: "1", sONGNAME: "Something else" },
]);

function world(initial: { nowPlaying: any; paused?: boolean; boxCount?: number }) {
  const state = { board: { paused: !!initial.paused, nowPlaying: initial.nowPlaying }, boxCount: initial.boxCount ?? 0, commands: [] as string[], nextCalls: [] as any[] };
  const fetchImpl = async (url: string, init?: any) => {
    const u = new URL(url);
    const reply = (value: unknown) => ({ ok: true, status: 200, text: async () => `cb(${JSON.stringify(value)})`, json: async () => value });
    if (u.pathname.endsWith("/api/karaoke/queue")) return reply(state.board);
    if (u.pathname.endsWith("/api/karaoke/next")) { state.nextCalls.push(JSON.parse(init.body)); state.board = { ...state.board, nowPlaying: null }; return reply({}); }
    if (u.pathname.endsWith("SearchServlet")) return reply({ number: "4", page: "1", songList });
    if (u.pathname.endsWith("PlaylistServlet")) return reply({ number: String(state.boxCount) });
    if (u.pathname.endsWith("CommandServlet")) { state.commands.push(`${u.searchParams.get("cmd")}:${u.searchParams.get("cmdValue")}`); return reply({ cmd: u.searchParams.get("cmd") }); }
    throw new Error("unexpected " + url);
  };
  let clock = 1_000_000;
  const bridge = createBridge({ cloudUrl: "https://cloud.test", token: "t", boxUrl: "http://box/demo", fetchImpl, log: () => {}, now: () => clock });
  return { state, bridge, advance: (ms: number) => { clock += ms; } };
}
const song = (extra: object = {}) => ({ id: 7, title: "Love", artist: "张学友", ...extra });

describe("reading the box", () => {
  it("should read JSONP with the wrapper cut off", () => assert.deepEqual(parseJsonp('cb({"number":"2"})'), { number: "2" }));
  it("should pick the song with the same title and artist before a cloud copy of the title", () => {
    const picked = pickSong(JSON.parse(songList), "Love", "张学友");
    assert.equal(picked.sONGBM, "10014728");
  });
  it("should pick nothing when no title matches", () => assert.equal(pickSong(JSON.parse(songList), "Zzz", ""), null));
});

describe("karaoke bridge", () => {
  it("should order the song on now when the box is idle", async () => {
    const { bridge, state } = world({ nowPlaying: song() });
    assert.equal(await bridge.tick(), "ordered");
    assert.deepEqual(state.commands, ["Add1:10014728"]);
  });

  it("should use the song number the app already knows without searching", async () => {
    const { bridge, state } = world({ nowPlaying: song({ karaokeCode: "555" }) });
    await bridge.tick();
    assert.deepEqual(state.commands, ["Add1:555"]);
  });

  it("should not order anything while the app queue is paused", async () => {
    const { bridge, state } = world({ nowPlaying: song(), paused: true });
    assert.equal(await bridge.tick(), "idle");
    assert.deepEqual(state.commands, []);
  });

  it("should wait while someone plays songs on the box by hand", async () => {
    const { bridge, state } = world({ nowPlaying: song(), boxCount: 2 });
    assert.equal(await bridge.tick(), "box busy");
    assert.deepEqual(state.commands, []);
  });

  it("should tell the app the song ended once the box was busy and is idle again", async () => {
    const { bridge, state } = world({ nowPlaying: song() });
    await bridge.tick();
    state.boxCount = 1; assert.equal(await bridge.tick(), "playing");
    state.boxCount = 0;
    assert.equal(await bridge.tick(), "playing"); // one idle read can be a flicker mid-song
    assert.equal(await bridge.tick(), "playing");
    assert.equal(await bridge.tick(), "finished");
    assert.deepEqual(state.nextCalls, [{ finishedId: 7 }]);
  });

  it("should skip a song the box does not have", async () => {
    const { bridge, state } = world({ nowPlaying: song({ title: "Zzz nothing", artist: "" }) });
    assert.equal(await bridge.tick(), "not found");
    assert.deepEqual(state.nextCalls, [{ finishedId: 7, skip: true }]);
    assert.deepEqual(state.commands, []);
  });

  it("should cut the song on the box when the app skipped it", async () => {
    const { bridge, state } = world({ nowPlaying: song() });
    await bridge.tick();
    state.boxCount = 1; await bridge.tick();
    state.board = { paused: false, nowPlaying: { id: 8, title: "Next one", artist: "" } as any };
    assert.equal(await bridge.tick(), "cut");
    assert.deepEqual(state.commands, ["Add1:10014728", "Skip:"]);
  });

  it("should give up on a song the box never started", async () => {
    const { bridge, state, advance } = world({ nowPlaying: song() });
    await bridge.tick();
    assert.equal(await bridge.tick(), "starting");
    advance(30_000);
    assert.equal(await bridge.tick(), "lost");
    assert.deepEqual(state.nextCalls, [{ finishedId: 7, skip: true }]);
  });
});

describe("searching the box for members", () => {
  it("should run the members' searches on the box and send the answers back", async () => {
    const posted: any[] = [];
    const fetchImpl = async (url: string, init?: any) => {
      const u = new URL(url);
      if (u.pathname.endsWith("/api/karaoke/jobs") && (!init || init.method !== "POST")) return { ok: true, status: 200, json: async () => ({ jobs: [{ id: "j1", q: "love" }] }), text: async () => "" };
      if (u.pathname.endsWith("/api/karaoke/jobs/j1")) { posted.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ ok: true }), text: async () => "" }; }
      if (u.pathname.endsWith("SearchServlet")) return { ok: true, status: 200, text: async () => `cb(${JSON.stringify({ number: "15", page: u.searchParams.get("page"), songList: songList })})`, json: async () => ({}) };
      throw new Error("unexpected " + url);
    };
    const bridge = createBridge({ cloudUrl: "https://cloud.test", token: "t", boxUrl: "http://box/demo", fetchImpl, log: () => {} });
    assert.equal(await bridge.serveSearches(), 1);
    assert.deepEqual(posted[0].songs.map((x: any) => x.code), ["999", "10014714", "10014728", "1"]);
    assert.equal(posted[0].songs[0].cloud, true);
  });
});

describe("a flaky line to the app", () => {
  it("should send an answer again when the first try fails", async () => {
    let tries = 0;
    const fetchImpl = async (url: string, init?: any) => {
      const u = new URL(url);
      if (u.pathname.endsWith("/api/karaoke/jobs") && (!init || init.method !== "POST")) return { ok: true, status: 200, json: async () => ({ jobs: [{ id: "a", q: "love" }] }), text: async () => "" };
      if (u.pathname.includes("/api/karaoke/jobs/")) { tries++; if (tries < 3) throw new TypeError("fetch failed"); return { ok: true, status: 200, json: async () => ({ ok: true }), text: async () => "" }; }
      if (u.pathname.endsWith("SearchServlet")) return { ok: true, status: 200, text: async () => `cb(${JSON.stringify({ number: "15", page: "1", songList: "[]" })})`, json: async () => ({}) };
      throw new Error("unexpected " + url);
    };
    const bridge = createBridge({ cloudUrl: "https://cloud.test", token: "t", boxUrl: "http://box/demo", fetchImpl, log: () => {} });
    await bridge.serveSearches();
    assert.equal(tries, 3);
  });
});

describe("several searches at once", () => {
  it("should work out one question once and answer every member who asked it", async () => {
    const posted: string[] = [];
    let boxCalls = 0;
    const fetchImpl = async (url: string, init?: any) => {
      const u = new URL(url);
      if (u.pathname.endsWith("/api/karaoke/jobs") && (!init || init.method !== "POST")) return { ok: true, status: 200, json: async () => ({ jobs: [{ id: "a", q: "love" }, { id: "b", q: "love" }, { id: "c", q: "rain" }] }), text: async () => "" };
      if (u.pathname.includes("/api/karaoke/jobs/")) { posted.push(u.pathname.split("/").pop()!); return { ok: true, status: 200, json: async () => ({ ok: true }), text: async () => "" }; }
      if (u.pathname.endsWith("SearchServlet")) { boxCalls++; return { ok: true, status: 200, text: async () => `cb(${JSON.stringify({ number: "15", page: "1", songList: "[]" })})`, json: async () => ({}) }; }
      throw new Error("unexpected " + url);
    };
    const bridge = createBridge({ cloudUrl: "https://cloud.test", token: "t", boxUrl: "http://box/demo", fetchImpl, log: () => {} });
    await bridge.serveSearches();
    assert.deepEqual([...posted].sort(), ["a", "b", "c"]);
    assert.ok(boxCalls <= 4, `the box was asked ${boxCalls} times`);
  });
});

describe("Chinese songs (the box finds them by pinyin initials)", () => {
  const chinese = JSON.stringify([{ cLOUD: 0, sINGER: "Tian Hou  陈势安", sONGBM: "10117177", sONGNAME: "天后(T.I)" }, { cLOUD: 0, sINGER: "Other", sONGBM: "9", sONGNAME: "太好了" }]);
  const boxFor = (answers: Record<string, string>) => async (url: string, init?: any) => {
    const u = new URL(url);
    const reply = (value: unknown) => ({ ok: true, status: 200, text: async () => `cb(${JSON.stringify(value)})`, json: async () => value });
    if (u.pathname.endsWith("/api/karaoke/queue")) return reply({ paused: false, nowPlaying: { id: 7, title: "天后", artist: "", boxQueries: ["天后", "th"] } });
    if (u.pathname.endsWith("PlaylistServlet")) return reply({ number: "0" });
    if (u.pathname.endsWith("SearchServlet")) return reply({ number: "15", page: "1", songList: answers[u.searchParams.get("songName") || ""] || "[]" });
    if (u.pathname.endsWith("CommandServlet")) { orders.push(u.searchParams.get("cmdValue")); return reply({}); }
    throw new Error("unexpected " + url);
  };
  const orders: Array<string | null> = [];

  it("should order a Chinese song found by its initials when its characters find nothing", async () => {
    orders.length = 0;
    const bridge = createBridge({ cloudUrl: "https://c.test", token: "t", boxUrl: "http://box/demo", fetchImpl: boxFor({ th: chinese }), log: () => {} });
    assert.equal(await bridge.tick(), "ordered");
    assert.deepEqual(orders, ["10117177"]);
  });
});

describe("the box's song list kept by the bridge", () => {
  const list = [
    { sONGBM: "1", sONGNAME: "小幸运(T.I)", sINGER: "Xiao Xing Yun  田馥甄", cLOUD: 0 },
    { sONGBM: "2", sONGNAME: "幸运星", sINGER: "Xing Yun Xing  某人", cLOUD: 0 },
    { sONGBM: "3", sONGNAME: "Love Me", sINGER: "Love Me  Nu'est", cLOUD: 1 },
  ];
  const bridge = () => createBridge({ cloudUrl: "https://c.test", token: "t", boxUrl: "http://box/demo", catalog: list, log: () => {} });

  it("should find a Chinese title the box's own search misses, whole title first", () => {
    assert.deepEqual(bridge().searchLocal("小幸运").map((x: any) => x.sONGBM), ["1"]);
  });
  it("should find a song by the pinyin the box writes beside the singer", () => {
    assert.deepEqual(bridge().searchLocal("xing yun").map((x: any) => x.sONGBM), ["1", "2"]);
  });
  it("should find a Chinese song by the first letters of its pinyin words", () => {
    assert.deepEqual(bridge().searchLocal("xxy").map((x: any) => x.sONGBM), ["1"]);
  });
  it("should find several songs that start with the same letters, the shorter title first", () => {
    assert.deepEqual(bridge().searchLocal("xy").map((x: any) => x.sONGBM), ["2"]);
  });
  it("should find an English song by the first letters of its words", () => {
    assert.deepEqual(bridge().searchLocal("lm").map((x: any) => x.sONGBM), ["3"]);
  });
  it("should find a singer's songs by the first letters of the singer's pinyin", () => {
    const singers = [{ name: "田馥甄", pinyin: "Tian Fu Zhen", picture: "", qt_name: "Hebe" }];
    const b = createBridge({ cloudUrl: "https://c.test", token: "t", boxUrl: "http://box/demo", catalog: list, singers, log: () => {} });
    assert.deepEqual(b.searchLocal("tfz").map((x: any) => x.sONGBM), ["1"]);
  });
  it("should not treat a single letter as initials", () => {
    assert.deepEqual(bridge().searchLocal("x").map((x: any) => x.sONGBM).sort(), ["1", "2"]);
  });
  it("should answer a member's search from its own list without asking the box", async () => {
    const posted: any[] = [];
    const fetchImpl = async (url: string, init?: any) => {
      const u = new URL(url);
      if (u.pathname.endsWith("/api/karaoke/jobs") && (!init || init.method !== "POST")) return { ok: true, status: 200, json: async () => ({ jobs: [{ id: "j9", q: "幸运", queries: ["幸运", "xy"] }] }) };
      if (u.pathname.endsWith("/api/karaoke/jobs/j9")) { posted.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ ok: true }) }; }
      throw new Error("the box must not be asked: " + url);
    };
    const b = createBridge({ cloudUrl: "https://c.test", token: "t", boxUrl: "http://box/demo", fetchImpl, catalog: list, log: () => {} });
    await b.serveSearches();
    assert.deepEqual(posted[0].songs.map((x: any) => x.code), ["2", "1"]);
  });
});

describe("linking the app's library to the box", () => {
  it("should link library songs the box has and leave the others", async () => {
    const list = [
      { sONGBM: "1", sONGNAME: "小幸运(T.I)", sINGER: "Xiao Xing Yun  田馥甄", cLOUD: 0 },
      { sONGBM: "3", sONGNAME: "Love Me", sINGER: "Love Me  Nu'est", cLOUD: 0 },
    ];
    const library = [{ id: 10, title: "小幸运", artist: "田馥甄", code: null }, { id: 11, title: "Not in the box", artist: "", code: null }, { id: 12, title: "Love Me", artist: "Nu'est", code: "3" }];
    const posted: any[] = [];
    const fetchImpl = async (url: string, init?: any) => {
      const u = new URL(url);
      if (u.pathname.endsWith("/api/karaoke/library")) return { ok: true, status: 200, json: async () => library };
      if (u.pathname.endsWith("/api/karaoke/link")) { posted.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({}) }; }
      throw new Error("unexpected " + url);
    };
    const bridge = createBridge({ cloudUrl: "https://c.test", token: "t", boxUrl: "http://box/demo", fetchImpl, catalog: list, log: () => {} });
    assert.equal(await bridge.linkLibrary(), 1);
    assert.deepEqual(posted[0].links, [{ id: 10, code: "1" }]);
  });
});

describe("starting the queue", () => {
  const worldWith = (board: any, boxCount: number) => {
    const nexts: any[] = [];
    const fetchImpl = async (url: string, init?: any) => {
      const u = new URL(url);
      const reply = (value: unknown) => ({ ok: true, status: 200, text: async () => `cb(${JSON.stringify(value)})`, json: async () => value });
      if (u.pathname.endsWith("/api/karaoke/queue")) return reply(board);
      if (u.pathname.endsWith("/api/karaoke/next")) { nexts.push(JSON.parse(init.body)); return reply({}); }
      if (u.pathname.endsWith("PlaylistServlet")) return reply({ number: String(boxCount) });
      throw new Error("unexpected " + url);
    };
    return { nexts, bridge: createBridge({ cloudUrl: "https://c.test", token: "t", boxUrl: "http://box/demo", fetchImpl, log: () => {} }) };
  };

  it("should start the first waiting song when nothing is on and the box is idle", async () => {
    const { bridge, nexts } = worldWith({ paused: false, nowPlaying: null, queue: [{ id: 5, title: "Love" }] }, 0);
    assert.equal(await bridge.tick(), "started");
    assert.deepEqual(nexts, [{}]);
  });
  it("should not start anything while the queue is paused", async () => {
    const { bridge, nexts } = worldWith({ paused: true, nowPlaying: null, queue: [{ id: 5, title: "Love" }] }, 0);
    assert.equal(await bridge.tick(), "idle");
    assert.deepEqual(nexts, []);
  });
  it("should wait while the box is busy with songs ordered by hand", async () => {
    const { bridge, nexts } = worldWith({ paused: false, nowPlaying: null, queue: [{ id: 5, title: "Love" }] }, 2);
    assert.equal(await bridge.tick(), "idle");
    assert.deepEqual(nexts, []);
  });
  it("should do nothing when nobody is waiting", async () => {
    const { bridge, nexts } = worldWith({ paused: false, nowPlaying: null, queue: [] }, 0);
    assert.equal(await bridge.tick(), "idle");
    assert.deepEqual(nexts, []);
  });
});

describe("exact songs and singers", () => {
  const songs = [
    { sONGBM: "1", sONGNAME: "Love(T.I)", sINGER: "Love  张学友", cLOUD: 0 },
    { sONGBM: "2", sONGNAME: "Love", sINGER: "Love  Other Singer", cLOUD: 0 },
    { sONGBM: "3", sONGNAME: "Love Me", sINGER: "Love Me  Nu'est", cLOUD: 0 },
    { sONGBM: "4", sONGNAME: "小幸运", sINGER: "Xiao Xing Yun  Hebe(田馥甄)", cLOUD: 0 },
  ];
  const singersList = [
    { name: "张学友", picture: "11001.jpg", pinyin: "Zhang Xue You", qt_name: "" },
    { name: "田馥甄", picture: "11002.jpg", pinyin: "Tian Fu Zhen", qt_name: "Hebe" },
    { name: "Nu'est", picture: "singer_photo.png", pinyin: "Nuest", qt_name: "" },
    { name: "Other Singer", picture: "11003.jpg", pinyin: "Other Singer", qt_name: "" },
  ];
  const bridge = () => createBridge({ cloudUrl: "https://c.test", token: "t", boxUrl: "http://box/demo", catalog: songs, singers: singersList, log: () => {} });

  it("should read the singers after the double space", () => {
    assert.deepEqual(singerNames("Xiao Xing Yun  Hebe(田馥甄), 张学友"), ["Hebe(田馥甄)", "张学友"]);
  });
  it("should pick the song with the same title AND singer, not just the same title", () => {
    assert.equal(exactSong(songs, "Love", "张学友")?.sONGBM, "1");
    assert.equal(exactSong(songs, "Love", "Other Singer")?.sONGBM, "2");
  });
  it("should find nothing when the singer does not match, rather than a wrong song", () => {
    assert.equal(exactSong(songs, "Love", "Someone Else"), null);
  });
  it("should never match a title that only contains the requested words", () => {
    assert.equal(exactSong([songs[2]], "Love", ""), null);
  });
  it("should match a singer written as Hebe(田馥甄) by the Chinese name", () => {
    assert.equal(exactSong(songs, "小幸运", "田馥甄")?.sONGBM, "4");
  });
  it("should list only singers that have songs, with their photo file", () => {
    const page = bridge().singersPage("", 1);
    const byName = new Map(page.singers.map((y: any) => [y.name, y]));
    assert.deepEqual([byName.get("张学友")?.photo, byName.get("田馥甄")?.photo, byName.get("Nu'est")?.photo], ["11001.jpg", "11002.jpg", ""]);
    assert.ok(page.singers.every((y: any) => y.songs > 0));
  });
  it("should find a singer by the English name", () => {
    assert.deepEqual(bridge().singersPage("hebe", 1).singers.map((x: any) => x.name), ["田馥甄"]);
  });
  it("should list one singer's songs with that singer's photo", () => {
    const answer = bridge().songsOfSinger("田馥甄", 1);
    assert.deepEqual(answer.songs.map((x: any) => [x.code, x.title, x.photo]), [["4", "小幸运", "11002.jpg"]]);
  });
});

describe("the singer's choices: original voice, repeat, and the box's own list", () => {
  const catalog = [{ sONGBM: "10", sONGNAME: "Love", sINGER: "Love  Beyond", cLOUD: 0 }];
  const make = (state: { board: any; count: number; queued?: any[]; controls?: string[]; vocalGranted?: boolean }) => {
    const commands: string[] = []; const posted: any[] = [];
    const fetchImpl = async (url: string, init?: any) => {
      const u = new URL(url);
      const reply = (value: unknown) => ({ ok: true, status: 200, text: async () => `cb(${JSON.stringify(value)})`, json: async () => value });
      if (u.pathname.endsWith("/api/karaoke/queue")) return reply(state.board);
      if (u.pathname.endsWith("/api/karaoke/box-state")) { posted.push(JSON.parse(init.body)); return reply({}); }
      if (u.pathname.endsWith("/api/karaoke/next")) return reply({});
      if (u.pathname.endsWith("/api/karaoke/controls")) { const commands = state.controls || []; state.controls = []; return reply({ commands }); }
      if (u.pathname.endsWith("/api/karaoke/vocal-claim")) return reply({ granted: state.vocalGranted !== false });
      if (u.pathname.endsWith("PlaylistServlet")) return reply({ number: String(state.count), songList: JSON.stringify(state.queued || []) });
      if (u.pathname.endsWith("CommandServlet")) { commands.push(u.searchParams.get("cmd")!); return reply({}); }
      throw new Error("unexpected " + url);
    };
    return { commands, posted, bridge: createBridge({ cloudUrl: "https://c.test", token: "t", boxUrl: "http://box/demo", fetchImpl, catalog, log: () => {} }) };
  };
  const board = (extra: object = {}) => ({ paused: false, nowPlaying: { id: 1, title: "Love", artist: "Beyond", vocal: "karaoke", repeat: 0, ...extra }, queue: [] });

  it("should leave the voice off for a karaoke song", async () => {
    const w = make({ board: board(), count: 0 });
    await w.bridge.tick();
    assert.deepEqual(w.commands, ["Add1"]);
  });
  it("should switch the singer's own voice on before the song is ordered", async () => {
    const w = make({ board: board({ vocal: "original" }), count: 0 });
    await w.bridge.tick();
    assert.deepEqual(w.commands, ["MuOr", "Add1"]);
  });
  it("should switch it back off for the next singer who wants no voice", async () => {
    const state = { board: board({ vocal: "original" }), count: 0 };
    const w = make(state);
    await w.bridge.tick();                       // voice on
    state.count = 1; await w.bridge.tick();      // playing
    state.count = 0; await w.bridge.tick(); await w.bridge.tick(); await w.bridge.tick(); // idle confirmed: finished
    state.board = board({ id: 2, vocal: "karaoke" });
    await w.bridge.tick();
    assert.deepEqual(w.commands, ["MuOr", "Add1", "MuOr", "Add1"]);
  });
  it("should press on the box the buttons the admin pressed in the app", async () => {
    const w = make({ board: { paused: false, nowPlaying: null, queue: [] }, count: 0, controls: ["Music_up", "Mute"] });
    await w.bridge.tick();
    assert.deepEqual(w.commands, ["Music_up", "Mute"]);
  });
  it("should press each admin button only once", async () => {
    const state = { board: { paused: false, nowPlaying: null, queue: [] }, count: 0, controls: ["Play"] };
    const w = make(state);
    await w.bridge.tick(); await w.bridge.tick();
    assert.deepEqual(w.commands, ["Play"]);
  });
  it("should keep track of the voice button when the admin presses it directly", async () => {
    const state = { board: board({ vocal: "original" }), count: 0, controls: ["MuOr"] };
    const w = make(state);
    await w.bridge.tick();
    assert.deepEqual(w.commands, ["MuOr", "Add1"]); // the admin's press already turned the voice on, so the song needs no second press
  });
  it("should switch the voice on while the song is playing when the singer taps it", async () => {
    const state = { board: board(), count: 0 };
    const w = make(state);
    await w.bridge.tick(); state.count = 1; await w.bridge.tick();
    state.board = board({ vocal: "original" });
    await w.bridge.tick();
    assert.deepEqual(w.commands, ["Add1", "MuOr"]);
  });
  it("should press the voice button only once for one change", async () => {
    const state = { board: board(), count: 0 };
    const w = make(state);
    await w.bridge.tick(); state.count = 1; await w.bridge.tick();
    state.board = board({ vocal: "original" });
    await w.bridge.tick(); await w.bridge.tick();
    assert.deepEqual(w.commands, ["Add1", "MuOr"]);
  });
  it("should not press the voice button when another bridge already claimed the change", async () => {
    // Two bridges (POS PC + the box's own app) both see the desired voice: only the claim winner presses MuOr,
    // otherwise the voice flips twice and Analog looks like it double-clicked.
    const state = { board: board(), count: 0, vocalGranted: false };
    const w = make(state);
    await w.bridge.tick(); state.count = 1; await w.bridge.tick();
    state.board = board({ vocal: "original" });
    await w.bridge.tick(); await w.bridge.tick();
    assert.deepEqual(w.commands, ["Add1"]); // no MuOr from this bridge
  });
  it("should play the song again when the singer presses Repeat", async () => {
    const state = { board: board(), count: 0 };
    const w = make(state);
    await w.bridge.tick(); state.count = 1; await w.bridge.tick();
    state.board = board({ repeat: 1 });
    assert.equal(await w.bridge.tick(), "repeated");
    assert.deepEqual(w.commands, ["Add1", "Reset"]);
    assert.equal(await w.bridge.tick(), "playing");   // the same press is not repeated twice
  });
  it("should report the songs waiting on the box itself", async () => {
    const w = make({ board: { paused: false, nowPlaying: null, queue: [] }, count: 2, queued: [{ xH: 7, sONGNAME: "Ordered by hand", sINGER: "Ordered  Someone" }] });
    await w.bridge.tick();
    assert.deepEqual(w.posted[0].songs, [{ id: "7", title: "Ordered by hand", artist: "Someone" }]);
  });
});

describe("finding the box on the network", () => {
  const BOX_IP = "192.168.1.20";
  // A box answers its song search with a song list; every other address does not answer at all.
  const network = async (url: string) => {
    if (url.startsWith(`http://${BOX_IP}:8084/demo/SearchServlet`)) return { text: async () => `cb({"songList":"[]"})` };
    throw new Error("no answer");
  };
  const interfaces = { Ethernet: [{ family: "IPv4", internal: false, address: "192.168.1.50" }], Loopback: [{ family: "IPv4", internal: true, address: "127.0.0.1" }], V6: [{ family: "IPv6", internal: false, address: "fe80::1" }] };

  it("should find a box that answers on the same network", async () => {
    assert.equal(await findBox({ fetchImpl: network, interfaces }), `http://${BOX_IP}:8084/demo`);
  });
  it("should return null when no address answers", async () => {
    assert.equal(await findBox({ fetchImpl: async () => { throw new Error("no answer"); }, interfaces }), null);
  });
  it("should not look at the loopback or IPv6 addresses", async () => {
    const seen = new Set<string>();
    await findBox({ fetchImpl: async (url: string) => { seen.add(url.split("/")[2]); throw new Error("no"); }, interfaces });
    assert.ok(![...seen].some((host) => host.startsWith("127.")));
  });
  it("should know a box by its song list", async () => {
    assert.equal(await isBox(`http://${BOX_IP}:8084/demo`, network), true);
  });
  it("should not take an ordinary web page for a box", async () => {
    assert.equal(await isBox("http://192.168.1.1:8084/demo", async () => ({ text: async () => "<html>router</html>" })), false);
  });
});

// A box that keeps its own playlist: Add1 adds a song at the end, Del1 removes one by the box's number, Skip cuts the first, and the test lets the first song end.
function playlistWorld(initial: { nowPlaying: any; queue?: any[]; lookahead?: number; paused?: boolean; controls?: string[] }) {
  const state = {
    board: { paused: !!initial.paused, lookahead: initial.lookahead ?? 3, nowPlaying: initial.nowPlaying as any, queue: (initial.queue || []) as any[] },
    playlist: [] as { xH: string; sONGBM: string; sONGNAME: string; sINGER: string }[],
    commands: [] as string[], nextCalls: [] as any[], nextXH: 100, countOverride: null as number | null,
  };
  const reply = (value: unknown) => ({ ok: true, status: 200, text: async () => `cb(${JSON.stringify(value)})`, json: async () => value });
  const fetchImpl = async (url: string, init?: any) => {
    const u = new URL(url);
    if (u.pathname.endsWith("/api/karaoke/queue")) return reply(state.board);
    if (u.pathname.endsWith("/api/karaoke/next")) {
      const body = JSON.parse(init.body);
      state.nextCalls.push(body);
      const next = body.hold ? null : state.board.queue.find((x: any) => x.id === body.startId) || state.board.queue[0]; // the app starts the first of its fair queue
      state.board = { ...state.board, nowPlaying: next || null, queue: state.board.queue.filter((x: any) => x !== next) };
      return reply({});
    }
    if (u.pathname.endsWith("/api/karaoke/controls")) return reply({ commands: initial.controls?.splice(0) ?? [] });
    if (u.pathname.endsWith("/api/karaoke/box-state")) return reply({});
    if (u.pathname.endsWith("PlaylistServlet")) return reply({ number: String(state.countOverride ?? state.playlist.length), songList: JSON.stringify(state.playlist) });
    if (u.pathname.endsWith("SearchServlet")) return reply({ number: "0", page: "1", songList: "[]" });
    if (u.pathname.endsWith("CommandServlet")) {
      const cmd = u.searchParams.get("cmd"); const value = u.searchParams.get("cmdValue") || "";
      state.commands.push(`${cmd}:${value}`);
      if (cmd === "Add1") state.playlist.push({ xH: String(state.nextXH++), sONGBM: value, sONGNAME: "song " + value, sINGER: "x" });
      if (cmd === "Del1") state.playlist = state.playlist.filter((x) => x.xH !== value);
      if (cmd === "Pro2") { // "play next": right behind the song playing
        const at = state.playlist.findIndex((x) => x.xH === value);
        if (at > 1) state.playlist.splice(1, 0, ...state.playlist.splice(at, 1));
      }
      if (cmd === "Skip") state.playlist.shift();
      return reply({ cmd });
    }
    throw new Error("unexpected " + url);
  };
  let clock = 1_000_000;
  const bridge = createBridge({ cloudUrl: "https://cloud.test", token: "t", boxUrl: "http://box/demo", fetchImpl, log: () => {}, now: () => clock });
  return { state, bridge, advance: (ms: number) => { clock += ms; } };
}
const req = (id: number, table: string, extra: object = {}) => ({ id, title: "Song " + id, artist: "x", table, vocal: "karaoke", repeat: 0, karaokeCode: "c" + id, ...extra });

describe("one song only once on the box", () => {
  const onBox = (xH: string, sONGBM: string) => ({ xH, sONGBM, sONGNAME: "song " + sONGBM, sINGER: "x" });
  it("should take the waiting copies of a song off the box and keep the one playing", async () => {
    const { bridge, state } = playlistWorld({ nowPlaying: null, lookahead: 2 });
    state.playlist.push(onBox("1", "a"), onBox("2", "a"), onBox("3", "b"), onBox("4", "b"));
    await bridge.tick();
    assert.deepEqual(state.playlist.map((x) => x.xH), ["1", "3"]);
  });
  it("should not order a song that is already in the box's list", async () => {
    const { bridge, state } = playlistWorld({ nowPlaying: req(1, "A"), queue: [], lookahead: 2 });
    state.playlist.push(onBox("1", "c1"));
    await bridge.tick();
    assert.deepEqual(state.commands.filter((c) => c.startsWith("Add1")), []);
  });
});

describe("loading songs ahead on the box", () => {
  it("should order the song on now and the next songs of the fair queue at once", async () => {
    const { bridge, state } = playlistWorld({ nowPlaying: req(1, "A"), queue: [req(2, "A"), req(3, "B"), req(4, "C")], lookahead: 3 });
    await bridge.tick();
    assert.deepEqual(state.commands, ["Add1:c1", "Add1:c2", "Add1:c3"]);
  });

  it("should not load more than the lookahead", async () => {
    const { bridge, state } = playlistWorld({ nowPlaying: req(1, "A"), queue: [req(2, "A"), req(3, "B"), req(4, "C"), req(5, "D")], lookahead: 2 });
    await bridge.tick();
    assert.deepEqual(state.commands, ["Add1:c1", "Add1:c2"]);
  });

  it("should load a third song of the same table when nobody else is waiting", async () => {
    const { bridge, state } = playlistWorld({ nowPlaying: req(1, "A"), queue: [req(2, "A"), req(3, "A")], lookahead: 3 });
    await bridge.tick();
    assert.deepEqual(state.commands, ["Add1:c1", "Add1:c2", "Add1:c3"]);
  });

  it("should take a table's extra song off the box when another table asks, and load the new table's song instead", async () => {
    const { bridge, state } = playlistWorld({ nowPlaying: req(1, "A"), queue: [req(2, "A"), req(3, "A")], lookahead: 3 });
    await bridge.tick();
    await bridge.tick(); // the box now shows all three: the bridge knows their numbers
    state.commands.length = 0;
    state.board.queue = [req(2, "A"), req(9, "B"), req(3, "A")]; // table B asked: its song comes before A's extra one
    await bridge.tick();
    const removed = state.commands.filter((c) => c.startsWith("Del1"));
    assert.equal(removed.length, 1, "the extra song of A is taken off");
    assert.deepEqual(state.commands.filter((c) => c.startsWith("Add1")), ["Add1:c9"]);
    assert.deepEqual(state.playlist.map((x) => x.sONGBM), ["c1", "c2", "c9"]);
  });

  it("should load the waiting song again when its turn comes", async () => {
    const { bridge, state } = playlistWorld({ nowPlaying: req(1, "A"), queue: [req(2, "A"), req(9, "B"), req(3, "A")], lookahead: 3 });
    await bridge.tick(); await bridge.tick();
    assert.deepEqual(state.playlist.map((x) => x.sONGBM), ["c1", "c2", "c9"]);
    state.playlist.shift(); // song 1 ended on the box
    await bridge.tick(); await bridge.tick(); await bridge.tick(); // missing 3 rounds, box list shows the next song: finished, the app moves on to song 2
    assert.deepEqual(state.nextCalls, [{ finishedId: 1 }]);
    await bridge.tick(); await bridge.tick();
    assert.deepEqual(state.playlist.map((x) => x.sONGBM), ["c2", "c9", "c3"]);
  });

  it("should tell the app a song ended when the box moves to the next loaded song", async () => {
    const { bridge, state } = playlistWorld({ nowPlaying: req(1, "A"), queue: [req(2, "A")], lookahead: 2 });
    await bridge.tick(); await bridge.tick();
    state.playlist.shift();
    await bridge.tick(); await bridge.tick();
    assert.equal(await bridge.tick(), "finished");
    assert.equal(state.board.nowPlaying.id, 2);
  });

  it("should cut the song on the box when the app skipped it", async () => {
    const { bridge, state } = playlistWorld({ nowPlaying: req(1, "A"), queue: [req(2, "A")], lookahead: 2 });
    await bridge.tick(); await bridge.tick();
    state.board = { ...state.board, nowPlaying: null, queue: [] };
    assert.equal(await bridge.tick(), "cut");
    assert.ok(state.commands.includes("Skip:"));
  });

  it("should load nothing new while the queue is paused", async () => {
    const { bridge, state } = playlistWorld({ nowPlaying: req(1, "A"), queue: [req(2, "A")], lookahead: 3, paused: true });
    await bridge.tick();
    assert.deepEqual(state.commands, ["Add1:c1"]);
  });

  it("should stop loading at a song the box does not have", async () => {
    const { bridge, state } = playlistWorld({ nowPlaying: req(1, "A"), queue: [req(2, "A", { karaokeCode: undefined, title: "Zzz nothing" }), req(3, "B")], lookahead: 3 });
    await bridge.tick();
    assert.deepEqual(state.commands, ["Add1:c1"]);
  });

  it("should press the repeat button when the singer asks for the song again", async () => {
    const { bridge, state } = playlistWorld({ nowPlaying: req(1, "A"), queue: [], lookahead: 2 });
    await bridge.tick(); await bridge.tick();
    state.board.nowPlaying = req(1, "A", { repeat: 1 });
    assert.equal(await bridge.tick(), "repeated");
    assert.ok(state.commands.includes("Reset:"));
  });

  it("should go back to one song at a time when the setting is turned off", async () => {
    const { bridge, state } = playlistWorld({ nowPlaying: req(1, "A"), queue: [req(2, "A")], lookahead: 2 });
    await bridge.tick(); await bridge.tick();
    state.board.lookahead = 0;
    await bridge.tick();
    assert.deepEqual(state.playlist.map((x) => x.sONGBM), ["c1"]);
  });
});

describe("app songs queue behind songs ordered on the box (strict FIFO)", () => {
  const byHand = (xH: string) => ({ xH, sONGBM: "h" + xH, sONGNAME: "by hand " + xH, sINGER: "x" });
  const busyBox = (extra: object = {}) => {
    const world = playlistWorld({ nowPlaying: req(1, "A"), queue: [req(2, "B")], lookahead: 2, ...extra });
    world.state.playlist.push(byHand("1"), byHand("2"), byHand("3"));
    return world;
  };
  const rounds = async (bridge: { tick: () => Promise<string> }, n: number) => { for (let i = 0; i < n; i++) await bridge.tick(); };

  it("should append app songs behind other people's waiting box songs (strict FIFO, no jump)", async () => {
    const { bridge, state } = busyBox();
    await rounds(bridge, 3);
    assert.deepEqual(state.playlist.map((x) => x.sONGBM), ["h1", "h2", "h3", "c1", "c2"]);
    assert.ok(!state.commands.some((c) => c.startsWith("Pro2")), "app pick never Pro2-jumps the queue");
  });

  it("should keep A other, B other, C mine in pick order when C is picked by app/WhatsApp", async () => {
    const world = playlistWorld({ nowPlaying: req(1, "A"), queue: [req(2, "B"), req(3, "C")], lookahead: 3 });
    world.state.playlist.push(byHand("1"), byHand("2")); // other people's songs already on the box
    await rounds(world.bridge, 3);
    assert.deepEqual(world.state.playlist.map((x) => x.sONGBM), ["h1", "h2", "c1", "c2", "c3"]);
    assert.ok(!world.state.commands.some((c) => c.startsWith("Pro2")));
    assert.ok(!world.state.commands.includes("Skip:"));
  });

  it("should append a new order behind the box queue instead of cutting the song playing (A, B, then WhatsApp C)", async () => {
    const world = playlistWorld({ nowPlaying: null, queue: [req(3, "C")], lookahead: 3 });
    world.state.playlist.push(byHand("1"), byHand("2")); // A playing, B waiting on the box
    await rounds(world.bridge, 3);
    assert.deepEqual(world.state.playlist.map((x) => x.sONGBM), ["h1", "h2", "c3"], "C joins the back: A, B, C");
    assert.ok(!world.state.commands.includes("Skip:"), "current song never cut");
    assert.ok(!world.state.commands.some((c) => c.startsWith("Pro2")), "C is not moved in front of B");
    assert.deepEqual(world.state.nextCalls, [], "C does not start in the app while A/B are ahead");
  });

  it("should append and never reorder while the box hides the playing song", async () => {
    const world = playlistWorld({ nowPlaying: null, queue: [req(3, "C")], lookahead: 3 });
    world.state.playlist.push(byHand("2")); // B waiting; A playing but hidden from the list
    world.state.countOverride = 2;
    await rounds(world.bridge, 3);
    assert.deepEqual(world.state.playlist.map((x) => x.sONGBM), ["h2", "c3"]);
    assert.ok(!world.state.commands.includes("Skip:"));
    assert.ok(!world.state.commands.some((c) => c.startsWith("Pro2")));
    assert.deepEqual(world.state.nextCalls, []);
  });

  it("should never interrupt the song playing", async () => {
    const { bridge, state } = busyBox();
    await rounds(bridge, 3);
    assert.ok(!state.commands.includes("Skip:"));
  });

  it("should take its song off without cutting the other one when it is cancelled before it starts", async () => {
    const { bridge, state } = busyBox({ queue: [] });
    await rounds(bridge, 2);
    state.board = { ...state.board, nowPlaying: null };
    await bridge.tick();
    assert.deepEqual(state.playlist.map((x) => x.sONGBM), ["h1", "h2", "h3"]);
  });

  it("should not press repeat while someone else's song is playing", async () => {
    const { bridge, state } = busyBox({ queue: [] });
    await rounds(bridge, 2);
    state.board.nowPlaying = req(1, "A", { repeat: 1 });
    await bridge.tick();
    assert.ok(!state.commands.includes("Reset:"));
  });
});

describe("staff re-order the songs on the box", () => {
  const byHand = (xH: string) => ({ xH, sONGBM: "h" + xH, sONGNAME: "by hand " + xH, sINGER: "x" });
  const withControls = (initial: { nowPlaying: any; queue?: any[] }) => {
    const pending: string[] = [];
    const world = playlistWorld({ ...initial, lookahead: 2, controls: pending });
    world.state.playlist.push(byHand("1"), byHand("2"), byHand("3"));
    return { ...world, pending };
  };
  const rounds = async (bridge: { tick: () => Promise<string> }, n: number) => { for (let i = 0; i < n; i++) await bridge.tick(); };

  it("should put the box's list in the order staff chose", async () => {
    const { bridge, state, pending } = withControls({ nowPlaying: null });
    pending.push("Order:3,2");
    await rounds(bridge, 2);
    assert.deepEqual(state.playlist.map((x) => x.xH), ["1", "3", "2"]);
  });

  it("should leave a song staff moved first in front of the app's songs", async () => {
    const { bridge, state, pending } = withControls({ nowPlaying: req(1, "A") });
    await rounds(bridge, 3);
    pending.push("Order:3,100,2");
    await rounds(bridge, 3);
    assert.deepEqual(state.playlist.map((x) => x.sONGBM), ["h1", "h3", "c1", "h2"]);
  });
});

describe("box songs and app songs in strict FIFO order", () => {
  const byHand = (xH: string) => ({ xH, sONGBM: "h" + xH, sONGNAME: "by hand " + xH, sINGER: "x" });
  const queued = (id: number, table: string, round: number) => req(id, table, { round });
  // The box plays 1 and holds 2..6; tables A (3 songs) and B (2 songs) wait in the app.
  const turnsWorld = () => {
    const world = playlistWorld({ nowPlaying: null, queue: [queued(1, "A", 1), queued(2, "A", 1), queued(3, "B", 1), queued(4, "B", 1), queued(5, "A", 2)], lookahead: 2 });
    Object.assign(world.state.board, { systemOn: true, perTurn: 2 });
    world.state.playlist.push(...["1", "2", "3", "4", "5", "6"].map(byHand));
    return world;
  };
  // Let the box play to the end, one song at a time, and note what it played.
  const playAll = async (world: ReturnType<typeof turnsWorld>, songs: number) => {
    const played: string[] = [];
    for (let i = 0; i < songs; i++) {
      for (let r = 0; r < 7; r++) await world.bridge.tick(); // includes the 3 missing rounds that confirm a song ended
      played.push(world.state.playlist[0]?.sONGBM);
      world.state.playlist.shift();
    }
    return played;
  };

  it("should play every earlier box song before later app picks, in pick order", async () => {
    assert.deepEqual(await playAll(turnsWorld(), 11), ["h1", "h2", "h3", "h4", "h5", "h6", "c1", "c2", "c3", "c4", "c5"]);
  });

  it("should not start an app song while a box song is playing", async () => {
    const world = turnsWorld();
    for (let r = 0; r < 4; r++) await world.bridge.tick();
    assert.deepEqual(world.state.nextCalls, []);
  });

  it("should start the earliest waiting app song next under strict FIFO", async () => {
    const world = turnsWorld();
    await playAll(world, 10);
    for (let r = 0; r < 4; r++) await world.bridge.tick();
    assert.deepEqual(world.state.nextCalls.at(-1), { finishedId: 4, startId: 5 });
  });

  it("should keep both earlier box songs in front of a table that has just asked", () => {
    const order = turnOrder({ systemIds: ["s2", "s3"], appSongs: [{ id: "a1", group: "A", round: 1 }], perTurn: 2, turn: { who: "system", count: 1 }, served: new Set() });
    assert.deepEqual(order, ["s2", "s3", "a1"]);
  });
});

describe("song system songs switch (the system is one more table)", () => {
  const handOrdered = [1, 2, 3, 4].map((n) => ({ cLOUD: 0, sINGER: "Singer", sONGBM: String(100 + n), sONGNAME: `Hand ${n}`, xH: String(n) }));
  function boxWorld(board: any) {
    const commands: string[] = []; const posted: any[] = [];
    const fetchImpl = async (url: string, init?: any) => {
      const u = new URL(url);
      const reply = (value: unknown) => ({ ok: true, status: 200, text: async () => `cb(${JSON.stringify(value)})`, json: async () => value });
      if (u.pathname.endsWith("/api/karaoke/queue")) return reply(board);
      if (u.pathname.endsWith("/api/karaoke/controls")) return reply({ commands: [] });
      if (u.pathname.endsWith("/api/karaoke/box-state")) { posted.push(JSON.parse(init.body)); return reply({}); }
      if (u.pathname.endsWith("PlaylistServlet")) return reply(u.searchParams.get("onSelectPage") === "true" ? { songList: JSON.stringify(handOrdered.filter((x) => !commands.includes(`Del1:${x.xH}`))) } : { number: String(handOrdered.filter((x) => !commands.includes(`Del1:${x.xH}`)).length) });
      if (u.pathname.endsWith("CommandServlet")) { commands.push(`${u.searchParams.get("cmd")}:${u.searchParams.get("cmdValue")}`); return reply({}); }
      throw new Error("unexpected " + url);
    };
    return { bridge: createBridge({ cloudUrl: "https://cloud.test", token: "t", boxUrl: "http://box/demo", fetchImpl: fetchImpl as any, log: () => {} }), commands, posted };
  }
  it("should keep every system song while the switch is on", async () => {
    const { bridge, commands, posted } = boxWorld({ paused: false, nowPlaying: null, queue: [], systemOn: true, perTurn: 2 });
    await bridge.tick();
    assert.deepEqual(commands, []);
    assert.equal(posted[0].songs.length, 4);
  });
  it("should take every system song off while the switch is off, but not the one playing", async () => {
    const { bridge, commands } = boxWorld({ paused: false, nowPlaying: null, queue: [], systemOn: false, perTurn: 2 });
    await bridge.tick();
    assert.deepEqual(commands.sort(), ["Del1:2", "Del1:3", "Del1:4"]);
  });
  it("should leave the box alone when the app sends no switch (older app)", async () => {
    const { bridge, commands } = boxWorld({ paused: false, nowPlaying: null, queue: [] });
    await bridge.tick();
    assert.deepEqual(commands, []);
  });
});

describe("single-instance lock (two bridges would double every order and button press)", () => {
  const lockIn = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "bridge-lock-")), "karaoke-bridge.lock");
  it("should let the first copy run and stop a second live copy", () => {
    const file = lockIn();
    const release = claimBridgeLock(file, 111, () => true);
    assert.ok(release);
    assert.equal(claimBridgeLock(file, 222, () => true), null);
    release();
    assert.ok(claimBridgeLock(file, 222, () => true)); // after the first copy stops, the next may run
  });
  it("should take over a lock left by a copy that is no longer running", () => {
    const file = lockIn();
    fs.writeFileSync(file, "999");
    assert.ok(claimBridgeLock(file, 222, () => false));
    assert.equal(fs.readFileSync(file, "utf8"), "222");
  });
  it("should keep the one-copy lock in the PC temp folder, so the POS app and the setup file see the same lock", async () => {
    const os = await import("node:os");
    const path = await import("node:path");
    assert.equal(LOCK_FILE, path.join(os.tmpdir(), "reborn-karaoke-bridge.lock"));
  });
});

describe("a song must never auto-skip mid-play", () => {
  it("should not finish the playing song on one empty box list read", async () => {
    const { bridge, state } = playlistWorld({ nowPlaying: req(1, "A"), queue: [req(2, "A")], lookahead: 2 });
    await bridge.tick(); await bridge.tick(); // ordered and known by number, playing
    const playing = state.playlist.slice();
    state.playlist = []; // one stale empty read while song 1 still plays
    await bridge.tick();
    assert.deepEqual(state.nextCalls, []);
    assert.ok(!state.commands.includes("Skip:"));
    state.playlist = playing; // the list is back: nothing was finished or cut
    await bridge.tick();
    assert.deepEqual(state.nextCalls, []);
    assert.equal(state.board.nowPlaying.id, 1);
  });
  it("should follow the song when its duplicate copy is taken off the box", async () => {
    const { bridge, state } = playlistWorld({ nowPlaying: req(1, "A"), queue: [], lookahead: 2 });
    state.playlist.push({ xH: "1", sONGBM: "c1", sONGNAME: "song c1", sINGER: "x" }, { xH: "2", sONGBM: "c1", sONGNAME: "song c1", sINGER: "x" });
    await bridge.tick(); await bridge.tick(); // bridge adopts a copy; the extra copy is taken off
    await bridge.tick();
    assert.deepEqual(state.nextCalls, [], "the song still plays under the other number: not finished");
    assert.ok(!state.commands.includes("Skip:"));
    assert.equal(state.board.nowPlaying.id, 1);
  });
  it("should not finish the playing song on one stale list that still shows other songs", async () => {
    const { bridge, state } = playlistWorld({ nowPlaying: req(1, "A"), queue: [req(2, "A")], lookahead: 2 });
    await bridge.tick(); await bridge.tick(); // ordered and known by number, playing
    const playing = state.playlist.slice();
    state.playlist = playing.slice(1); // one stale/truncated read: song 1 missing, song 2 still listed, song 1 still plays
    await bridge.tick();
    assert.deepEqual(state.nextCalls, []);
    assert.ok(!state.commands.includes("Skip:"));
    state.playlist = playing; // the list is back: nothing was finished or cut
    await bridge.tick();
    assert.deepEqual(state.nextCalls, []);
    assert.equal(state.board.nowPlaying.id, 1);
  });
  it("should finish only after the playing song is missing 3 rounds in a row", async () => {
    const { bridge, state } = playlistWorld({ nowPlaying: req(1, "A"), queue: [req(2, "A")], lookahead: 2 });
    await bridge.tick(); await bridge.tick();
    state.playlist.shift(); // song 1 really ended
    await bridge.tick(); assert.deepEqual(state.nextCalls, []);
    await bridge.tick(); assert.deepEqual(state.nextCalls, []);
    assert.equal(await bridge.tick(), "finished");
    assert.equal(state.board.nowPlaying.id, 2);
  });
  it("should not finish on empty box lists until they persist 12 seconds", async () => {
    const { bridge, state, advance } = playlistWorld({ nowPlaying: req(1, "A"), queue: [req(2, "A")], lookahead: 2 });
    await bridge.tick(); await bridge.tick();
    state.playlist = []; // box list and count both read empty mid-song (flicker / weak Wi-Fi)
    for (let r = 0; r < 4; r++) await bridge.tick();
    assert.deepEqual(state.nextCalls, [], "empty reads for ~6 s: not finished");
    advance(13_000);
    assert.equal(await bridge.tick(), "finished");
  });
  it("should not finish while the box hides the playing song from its list", async () => {
    const { bridge, state, advance } = playlistWorld({ nowPlaying: req(1, "A"), queue: [req(2, "A")], lookahead: 2 });
    await bridge.tick(); await bridge.tick(); // ordered and known by number, playing
    const playing = state.playlist.slice();
    state.playlist = playing.slice(1); // the box counts the playing song but does not list it
    state.countOverride = playing.length;
    for (let r = 0; r < 4; r++) { advance(10_000); await bridge.tick(); }
    assert.deepEqual(state.nextCalls, [], "40 s missing while hidden: still playing, not finished");
    assert.ok(!state.commands.includes("Skip:"));
    state.playlist = playing; state.countOverride = null; // the list shows it again
    await bridge.tick();
    assert.deepEqual(state.nextCalls, []);
    assert.equal(state.board.nowPlaying.id, 1);
  });
  it("should not finish on one idle count flicker in one-song-at-a-time mode", async () => {
    const { bridge, state } = world({ nowPlaying: song() });
    await bridge.tick();
    state.boxCount = 1; await bridge.tick(); // playing
    state.boxCount = 0; assert.equal(await bridge.tick(), "playing"); // flicker
    state.boxCount = 1; assert.equal(await bridge.tick(), "playing"); // still playing
    assert.deepEqual(state.nextCalls, []);
  });
});
