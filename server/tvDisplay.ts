// TV screens: each TV opens its own address (/tv/<token>) in a browser and this module feeds it — the songs waiting (with
// their tables), gift effects as they happen, and "something changed" nudges. The admin decides, per TV, what it shows
// and which tables it follows. Everything the public pages receive is first names, song titles and table labels only.
import type { Express, Request, Response } from "express";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { IMAGE_SECONDS, MAX_TV_SCREENS, cleanImageRequest, cleanSetup, screenCovers, songLinesFor, type GiftEvent, type TvScreen, type TvSetup } from "./tvLogic";
import { tr } from "./i18n";
import { TV_CODE_TTL_MS, TvPairings, isTvCode, type KaraokeLink } from "./tvPairing";

export interface TvDeps {
  requireAdmin(handler: (req: Request, res: Response) => Promise<unknown>): (req: Request, res: Response) => unknown;
  companyId(req: Request): Promise<number>;
  /** The company's name on the shared host ("" for the platform's own company), put in the TV's address so its page opens in the right company. */
  tenantSlug(req: Request): string;
  songBoard(companyId: number): Promise<{ nowPlaying?: Record<string, unknown> | null; queue?: Array<Record<string, unknown>> }>;
  readSetting(): Promise<string | null>;
  writeSetting(value: string): Promise<void>;
  /** Every gift this company sells (its name, picture, effect and price), cheapest first, for the TV test. */
  giftTypes(companyId: number): Promise<Array<{ name: string; emoji: string; imageUrl: string; animation: string; kgoldCost: number }>>;
  /** Any other saved value of the company (the pictures that stay on a TV are kept so a new version of the app does not drop them). */
  readValue(key: string): Promise<string | null>;
  writeValue(key: string, value: string): Promise<void>;
  /** Told whenever anything changes in the app (a song queued, a song finished …). */
  onAppChange(listener: (resource: string) => void): void;
  /** The song system's address and key, handed to the box with the TV link so one code links both. */
  karaokeLink(req: Request): Promise<KaraokeLink>;
}

// Which version of the app answers: a TV page left open for days reloads itself when this changes, so it never keeps old code.
const SERVER_BUILD = process.env.RAILWAY_GIT_COMMIT_SHA || process.env.RAILWAY_DEPLOYMENT_ID || "";
const MAX_PAGES_PER_TV = 20;
const HEARTBEAT_MS = 20_000;
const REFRESH_DELAY_MS = 250;
const RECENT_GIFTS_KEPT = 20;
const RECENT_GIFTS_SHOWN = 8;
const CHANGE_WORDS = /song|queue|karaoke|tv/i;
const MAX_TEST_GIFTS = 60;
const TEST_GAP_MS = 15_000; // a little longer than one gift stays on a TV
const TEST_SCENES =["rose", "fireworks", "rocket", "cake", "crown", "heart", "whale"];
const TEST_EMOJI: Record<string, string> = { rose: "🌹", fireworks: "🎆", rocket: "🚀", cake: "🎂", crown: "👑", heart: "❤️", whale: "🐋" };

let deps: TvDeps | null = null;
let testCounter = 0;
const pairings = new TvPairings(); // codes shown on TVs that are waiting to be linked
const pages = new Map<string, Set<Response>>(); // TV token → the pages open on that TV right now
const recentGifts = new Map<number, GiftEvent[]>(); // company → latest gifts (in memory: starts empty after a restart)

/** A picture the admin put on a TV for a while (memory only: gone after a restart, which is fine for something shown for seconds). */
interface ImageShow { id: string; mime: string; bytes: Buffer; caption: string; endsAt: number } // endsAt Infinity = until the admin takes it off
const shownImages = new Map<string, ImageShow>(); // TV token → what it shows now

// A picture that is no longer on show can still be fetched for a while: a TV page that started drawing it as a gift asks for it again and again while the effect plays.
const RECENT_PICTURE_MS = 60 * 60 * 1000;
const recentPictures = new Map<string, { show: ImageShow; at: number }>(); // picture id → it
function rememberPicture(show: ImageShow) {
  const now = Date.now();
  recentPictures.forEach((entry, id) => { if (now - entry.at > RECENT_PICTURE_MS) recentPictures.delete(id); });
  recentPictures.set(show.id, { show, at: now });
}

const PICTURES_KEY = "tvPictures";
type StoredPicture = { id: string; mime: string; data: string; caption: string };

async function storedPictures(): Promise<Record<string, StoredPicture>> {
  try { return JSON.parse((await deps!.readValue(PICTURES_KEY)) || "{}"); } catch { return {}; }
}

/** What a TV shows now: a picture for a few seconds (memory), or one set to stay until taken off (kept in the database, so it survives a new version of the app). */
async function imageOn(token: string): Promise<ImageShow | null> {
  const show = shownImages.get(token);
  if (show && show.endsAt <= Date.now()) shownImages.delete(token);
  else if (show) return show;
  const kept = (await storedPictures())[token];
  if (!kept) return null;
  const restored: ImageShow = { id: kept.id, mime: kept.mime, bytes: Buffer.from(kept.data, "base64"), caption: kept.caption, endsAt: Infinity };
  shownImages.set(token, restored);
  return restored;
}

async function keepPictures(change: (kept: Record<string, StoredPicture>) => void): Promise<void> {
  const kept = await storedPictures();
  change(kept);
  await deps!.writeValue(PICTURES_KEY, JSON.stringify(kept));
}
/** What a TV page is told about its picture: the length is "seconds left", so a TV with a different clock still ends it on time. */
const imageNote = (show: ImageShow | null) => (show ? { id: show.id, caption: show.caption, seconds: Number.isFinite(show.endsAt) ? Math.max(1, Math.ceil((show.endsAt - Date.now()) / 1000)) : IMAGE_SECONDS.untilRemoved } : null);

/** The admin typed the code a song-system box shows: the box receives the bridge's key and address (the code is used up once the box has read it). */
export function linkKaraokeBox(code: string, link: KaraokeLink): boolean {
  return isTvCode(code) && pairings.assign(code, { path: "", karaoke: link });
}

const WRONG_KEY_DELAY_MS = 1_000;
const BOX_SCREEN_NAME = "Karaoke box";

/** The TV screen a self-linking box follows: the first overlay screen that shows every table, or a new one made now. */
async function overlayScreen(): Promise<TvScreen> {
  const setup = await loadSetup();
  const existing = setup.screens.find((screen) => screen.view === "overlay" && screen.tables.length === 0);
  if (existing) return existing;
  const made: TvScreen = { id: makeId(), name: BOX_SCREEN_NAME, token: makeToken(), view: "overlay", tables: [] };
  const saved = cleanSetup({ screens: [...setup.screens, made] }, makeId, makeToken);
  await deps!.writeSetting(JSON.stringify(saved));
  return saved.screens.find((screen) => screen.token === made.token) ?? made;
}

const makeId = () => randomBytes(4).toString("hex");
const makeToken = () => randomBytes(12).toString("hex");

async function loadSetup(): Promise<TvSetup> {
  const raw = await deps!.readSetting();
  let stored: unknown = null;
  try { stored = raw ? JSON.parse(raw) : null; } catch { /* unreadable value: start from an empty setup */ }
  return cleanSetup(stored, makeId, makeToken);
}

async function screenFor(token: string): Promise<TvScreen | undefined> {
  return (await loadSetup()).screens.find((screen) => screen.token === token);
}

function write(res: Response, event: string, data: unknown) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  (res as unknown as { flush?: () => void }).flush?.();
}

function sendToTv(token: string, event: string, data: unknown): number {
  const open = pages.get(token);
  if (!open) return 0;
  let delivered = 0;
  Array.from(open).forEach((res) => {
    try { write(res, event, data); delivered++; } catch { open.delete(res); }
  });
  return delivered;
}

function sendToAll(event: string, data: unknown = {}) {
  pages.forEach((_open, token) => sendToTv(token, event, data));
}

const showsGifts = (screen: TvScreen) => screen.view === "overlay" || screen.view === "gifts";

/** A gift was sent in KOS: every TV that shows gifts and follows the sender's or receiver's table plays the effect. */
export async function publishTvGift(companyId: number, gift: GiftEvent): Promise<void> {
  if (!deps) return;
  recentGifts.set(companyId, [gift, ...(recentGifts.get(companyId) ?? [])].slice(0, RECENT_GIFTS_KEPT));
  const { screens } = await loadSetup();
  for (const screen of screens) {
    if (showsGifts(screen) && screenCovers(screen, [gift.fromTable, gift.toTable])) sendToTv(screen.token, "gift", gift);
  }
}

// A TV page opened before pictures existed only knows "gift": it is sent the picture as a gift (the picture rises behind the gift effect) until it reloads.
const picturePages = new WeakSet<Response>(); // pages that know the "image" event (they ask for the stream with ?img=1)
const pictureAsGift = (token: string, show: ImageShow, address: string, query: string): GiftEvent => ({
  id: `picture-${show.id}`, giftName: show.caption || "🖼️", emoji: "🖼️", imageUrl: `${address}/api/tv/${token}/image/${show.id}${query}`, animation: "",
  fromName: "", fromTable: "", toName: "", toTable: "", kgold: 0,
});

function sendPicture(token: string, show: ImageShow, address: string, query: string): number {
  const open = pages.get(token);
  if (!open) return 0;
  let delivered = 0;
  Array.from(open).forEach((res) => {
    try {
      if (picturePages.has(res)) write(res, "image", imageNote(show));
      else write(res, "gift", pictureAsGift(token, show, address, query));
      delivered++;
    } catch { open.delete(res); }
  });
  return delivered;
}

const withOnline = (screen: TvScreen) => {
  const open = Array.from(pages.get(screen.token) ?? []);
  return { ...screen, online: open.length, upToDate: open.filter((res) => picturePages.has(res)).length }; // upToDate: pages that know the picture feature
};

export function registerTvRoutes(app: Express, injected: TvDeps) {
  deps = injected;

  let refreshTimer: ReturnType<typeof setTimeout> | null = null;
  injected.onAppChange((resource) => {
    if (!CHANGE_WORDS.test(resource) || refreshTimer) return;
    refreshTimer = setTimeout(() => { refreshTimer = null; sendToAll("refresh"); }, REFRESH_DELAY_MS); // one nudge for a burst of changes
  });

  // ---- admin ----

  app.get("/api/reborn/admin/tv", injected.requireAdmin(async (req, res) => {
    const gifts = (await injected.giftTypes(await injected.companyId(req))).map((gift) => ({ name: gift.name, emoji: gift.emoji, kgold: gift.kgoldCost }));
    res.json({ screens: (await loadSetup()).screens.map(withOnline), max: MAX_TV_SCREENS, gifts });
  }));

  app.put("/api/reborn/admin/tv", injected.requireAdmin(async (req, res) => {
    const setup = cleanSetup(req.body, makeId, makeToken);
    await injected.writeSetting(JSON.stringify(setup));
    sendToAll("refresh");
    res.json({ screens: setup.screens.map(withOnline), max: MAX_TV_SCREENS });
  }));

  // Plays a sample gift on one TV so the admin can see how it looks there.
  app.post("/api/reborn/admin/tv/test-gift", injected.requireAdmin(async (req, res) => {
    const screen = await screenFor(String(req.body?.token || ""));
    if (!screen) return res.status(404).json({ message: "Unknown TV" });
    // One press plays the next of the company's real gifts; with `all` every gift is played one after another (cheapest first), so each gift and its price can be checked on the TV.
    const own = await injected.giftTypes(await injected.companyId(req));
    const makeTestGift = (pick: (typeof own)[number] | null, index: number): GiftEvent => {
      const scene = pick?.animation || TEST_SCENES[index % TEST_SCENES.length];
      return {
        id: `test-${Date.now()}-${index}`, giftName: pick?.name || scene, emoji: pick?.emoji || TEST_EMOJI[scene] || "🎁", imageUrl: pick?.imageUrl || "", animation: scene,
        fromName: "Alex", fromTable: "5", toName: "Sam", toTable: "9", kgold: pick?.kgoldCost ?? 0,
        topGifters: [{ name: "Alex", photo: "", sent: 900000 }, { name: "Mia", photo: "", sent: 450000 }, { name: "Ben", photo: "", sent: 120000 }],
      };
    };
    if (!showsGifts(screen)) return res.json({ shown: false, delivered: 0 });
    if (req.body?.all) {
      const list = own.slice(0, MAX_TEST_GIFTS);
      // A TV keeps only a few gifts waiting, so they are sent one at a time, as each one finishes.
      list.forEach((pick, index) => setTimeout(() => sendToTv(screen.token, "gift", makeTestGift(pick, index)), index * TEST_GAP_MS));
      return res.json({ shown: true, delivered: list.length ? 1 : 0, count: list.length });
    }
    const tapped = Number.isInteger(req.body?.giftIndex) ? own[req.body.giftIndex] : undefined; // the gift the admin tapped in the list
    const index = tapped ? req.body.giftIndex : testCounter++;
    res.json({ shown: true, delivered: sendToTv(screen.token, "gift", makeTestGift(tapped ?? (own.length ? own[index % own.length] : null), index)), count: 1 });
  }));

  // A picture on the TVs (Admin › Lights & TV › TV): one screen or every screen, for a few seconds, with an optional line under it.
  app.post("/api/reborn/admin/tv/show-image", injected.requireAdmin(async (req, res) => {
    const wanted = cleanImageRequest(req.body);
    if ("error" in wanted) {
      return res.status(400).json({ message: wanted.error === "big"
        ? tr(req, { en: "That picture is too big. Choose a smaller one.", zh: "图片太大，请选择较小的图片。", id: "Gambar terlalu besar. Pilih yang lebih kecil." })
        : tr(req, { en: "Choose a picture first (png, jpg, webp or gif).", zh: "请先选择图片（png、jpg、webp 或 gif）。", id: "Pilih gambar dulu (png, jpg, webp atau gif)." }) });
    }
    const { screens } = await loadSetup();
    const targets = screens.filter((screen) => screen.token && screen.view !== "off" && (!wanted.token || wanted.token === "all" || wanted.token === screen.token));
    const show: ImageShow = { id: randomBytes(6).toString("hex"), mime: wanted.mime, bytes: wanted.bytes, caption: wanted.caption, endsAt: wanted.seconds === IMAGE_SECONDS.untilRemoved ? Infinity : Date.now() + wanted.seconds * 1000 };
    rememberPicture(show);
    // An older box app draws the picture as a gift and needs the whole address (a company on the shared host also its name).
    const slug = injected.tenantSlug(req);
    const address = (await injected.karaokeLink(req)).cloudUrl.replace(/\/+$/, "");
    const withTenant = slug ? `?tenant=${encodeURIComponent(slug)}` : "";
    let delivered = 0;
    const isPermanent = !Number.isFinite(show.endsAt);
    await keepPictures((kept) => {
      for (const screen of targets) {
        if (isPermanent) kept[screen.token] = { id: show.id, mime: show.mime, data: show.bytes.toString("base64"), caption: show.caption };
        else delete kept[screen.token];
      }
    });
    for (const screen of targets) {
      shownImages.set(screen.token, show);
      delivered += sendPicture(screen.token, show, address, withTenant);
    }
    res.json({ shown: targets.length > 0, screens: targets.length, delivered });
  }));

  app.post("/api/reborn/admin/tv/hide-image", injected.requireAdmin(async (req, res) => {
    const token = String(req.body?.token ?? "");
    const { screens } = await loadSetup();
    const hidden = screens.filter((screen) => !token || token === "all" || token === screen.token);
    await keepPictures((kept) => { for (const screen of hidden) delete kept[screen.token]; });
    for (const screen of hidden) {
      shownImages.delete(screen.token);
      sendToTv(screen.token, "image-off", {});
    }
    res.json({ ok: true });
  }));

  // The admin types the code a TV shows next to one of the TV screens: the TV then opens that screen's page by itself.
  app.post("/api/reborn/admin/tv/pair", injected.requireAdmin(async (req, res) => {
    const code = String(req.body?.code ?? "").replace(/\s/g, "");
    if (!isTvCode(code)) return res.status(400).json({ message: "Enter the 6-digit code shown on the TV" });
    const screen = (await loadSetup()).screens.find((item) => item.id === String(req.body?.screenId ?? ""));
    if (!screen || !screen.token) return res.status(404).json({ message: "Save the TV screen first" });
    const slug = injected.tenantSlug(req);
    const linked = pairings.assign(code, { path: `/tv/${screen.token}${slug ? `?tenant=${encodeURIComponent(slug)}` : ""}`, karaoke: await injected.karaokeLink(req) });
    if (!linked) return res.status(404).json({ message: "That code is not on any TV (it may have expired: open the TV page again for a new one)" });
    res.json({ ok: true });
  }));

  // ---- a TV waiting to be linked (no login) ----

  app.post("/api/tv/pair", (_req, res) => {
    const code = pairings.create();
    if (!code) return res.status(429).json({ message: "Too many TVs are waiting, try again in a few minutes" });
    res.set("Cache-Control", "no-store").json({ code, expiresInSeconds: TV_CODE_TTL_MS / 1000 });
  });

  // A box whose app was built with the club's box key (BOX_SETUP_KEY on the server) links itself: no code to type. It gets the TV page (an overlay
  // screen is made if there is none) and the song system's address and key. Wrong or missing key = refused; the server has no key = switched off.
  app.post("/api/tv/enroll", async (req, res) => {
    const wanted = Buffer.from(process.env.BOX_SETUP_KEY || "");
    const given = Buffer.from(String(req.get("x-box-key") || ""));
    const isKnown = wanted.length > 0 && given.length === wanted.length && timingSafeEqual(wanted, given);
    if (!isKnown) {
      await new Promise((later) => setTimeout(later, WRONG_KEY_DELAY_MS)); // slows guessing
      return res.status(401).json({ message: "Bad box key" });
    }
    try {
      const screen = await overlayScreen();
      const slug = injected.tenantSlug(req);
      res.set("Cache-Control", "no-store").json({ path: `/tv/${screen.token}${slug ? `?tenant=${encodeURIComponent(slug)}` : ""}`, karaoke: await injected.karaokeLink(req) });
    } catch (error) {
      console.error("box enroll", error);
      res.status(500).json({ message: "Could not set the box up" });
    }
  });

  app.get("/api/tv/pair/:code", (req, res) => {
    const answer = isTvCode(req.params.code) ? pairings.poll(req.params.code) : { status: "expired" as const };
    res.set("Cache-Control", "no-store").json(answer.status === "linked" ? { status: "linked", path: answer.link.path, ...(answer.link.karaoke ? { karaoke: answer.link.karaoke } : {}) } : answer);
  });

  // ---- the TV pages (no login: the secret address is the key) ----

  app.get("/api/tv/:token/state", async (req, res) => {
    try {
      const screen = await screenFor(req.params.token);
      if (!screen) return res.status(404).json({ message: "Unknown TV" });
      const companyId = await injected.companyId(req);
      const lines = songLinesFor(await injected.songBoard(companyId), screen);
      const gifts = (recentGifts.get(companyId) ?? []).filter((gift) => screenCovers(screen, [gift.fromTable, gift.toTable])).slice(0, RECENT_GIFTS_SHOWN);
      res.set("Cache-Control", "no-store").json({ name: screen.name, view: screen.view, tables: screen.tables, ...lines, gifts, image: imageNote(await imageOn(screen.token)), build: SERVER_BUILD });
    } catch (error) {
      console.error("tv state", error);
      res.status(500).json({ message: "TV data is not available" });
    }
  });

  app.get("/api/tv/:token/image/:id", async (req, res) => {
    const screen = await screenFor(req.params.token);
    const show = screen ? ((await imageOn(screen.token)) ?? null) : null;
    const wanted = show && show.id === req.params.id ? show : screen ? recentPictures.get(req.params.id)?.show : undefined;
    if (!wanted) return res.status(404).end();
    res.set({ "Content-Type": wanted.mime, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }).send(wanted.bytes);
  });

  app.get("/api/tv/:token/stream", async (req, res) => {
    try {
      const screen = await screenFor(req.params.token);
      if (!screen) return res.status(404).json({ message: "Unknown TV" });
      const open = pages.get(screen.token) ?? new Set<Response>();
      if (open.size >= MAX_PAGES_PER_TV) return res.status(429).json({ message: "Too many pages are open on this TV" });
      res.status(200);
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders?.();
      write(res, "ready", { at: Date.now() });
      if (req.query.img === "1") picturePages.add(res);
      open.add(res);
      pages.set(screen.token, open);
      const heartbeat = setInterval(() => {
        try { res.write(": keepalive\n\n"); (res as unknown as { flush?: () => void }).flush?.(); } catch { clearInterval(heartbeat); open.delete(res); }
      }, HEARTBEAT_MS);
      req.on("close", () => { clearInterval(heartbeat); open.delete(res); });
    } catch (error) {
      console.error("tv stream", error);
      if (!res.headersSent) res.status(500).json({ message: "TV data is not available" });
    }
  });
}
