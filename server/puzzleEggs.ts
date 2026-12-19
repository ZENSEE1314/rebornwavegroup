// Spending eggs: a paid bill earns pet EXP and (from the minimum spend) one egg, claimed by scanning the QR printed
// on the receipt. The egg hatches into one of the 4 pieces of a puzzle prize. Rules and maths: shared/puzzleEggs.ts.
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { Express, Request, Response } from "express";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { db } from "./db";
import { currentTenant, homeCompanySlug } from "./tenantContext";
import { requireAuth, getUserId } from "./multiAuth";
import { pick, reqLang, tr, userLang } from "./i18n";
import { sendRebornUserNotification } from "./bridgeX";
import { PET_CATALOG, grantHomeItem, wornByPet } from "./petHome";
import {
  appSettings, eggClaims, ledgerEntries, petEggs, pets, posProducts, posTickets, puzzlePieces, puzzlePrizes, puzzleWins, users,
} from "@shared/schema";
import {
  EGG_TIERS, MAX_PET_LEVEL, addPiece, cleanEggConfig, cleanPieceCount, readPieces, eggTierFor, expFor, expForLevel, hatchAtFor, levelCurve, levelOf,
  pickPrize, slotFromRoll, spendOf, type EggConfig, type EggTier, type Pieces,
} from "@shared/puzzleEggs";

const CONFIG_KEY = "puzzleConfig";
const SECRET_KEY = "eggQrSecret";
const RANKING_SIZE = 50;
const MAX_PICK_TRIES = 4;
const RECENT_EGGS = 12;
const RECENT_WINS = 50;
const ADMIN_PET_LIST = 100;
const DAY_MS = 86_400_000;
// A test egg (POS button) hides behind a negative ticket number, hatches fast and gives no prize.
const TEST_ORDER_NO = "TEST-EGG";
const TEST_HATCH_MS = 2 * 60_000;
const MAX_TICKET_ID = 2_000_000_000;
const PHOTO_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_PHOTO_CHARS = 900_000; // the app shrinks it first; this is only the limit
const ALBUM_SIZE = 60;

type Deps = {
  requireAdmin: (handler: (req: Request, res: Response) => Promise<any>) => (req: Request, res: Response) => Promise<any>;
  requireStaff: (handler: (req: Request, res: Response) => Promise<any>) => (req: Request, res: Response) => Promise<any>;
  logAdmin: (req: Request, o: { targetUserId?: string; targetType: string; targetId?: string; action: string; entityType: string; oldValues?: any; newValues?: any; description: string }) => Promise<void>;
  moveStock: (productId: number, delta: number, reason: string, note: string, userId: string) => Promise<{ before: number; name: string; units: number } | null>;
  publicBase: (req: Request) => string;
};

const setting = async (key: string) => (await db.select().from(appSettings).where(eq(appSettings.key, key)).limit(1))[0]?.value || "";
const saveSetting = (key: string, value: string) =>
  db.insert(appSettings).values({ key, value, updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });

export async function loadEggConfig(): Promise<EggConfig> {
  try { return cleanEggConfig(JSON.parse((await setting(CONFIG_KEY)) || "{}")); } catch { return cleanEggConfig({}); }
}

async function qrSecret(): Promise<string> {
  const saved = await setting(SECRET_KEY);
  if (saved) return saved;
  await db.insert(appSettings).values({ key: SECRET_KEY, value: randomBytes(24).toString("base64url"), updatedAt: new Date() }).onConflictDoNothing();
  return (await setting(SECRET_KEY));
}
const signTicket = async (ticketId: number) => createHmac("sha256", await qrSecret()).update(`egg:${ticketId}`).digest("base64url").slice(0, 16);

async function tokenFor(ticketId: number): Promise<string> { return `${ticketId}.${await signTicket(ticketId)}`; }

// The ticket number inside a scanned token, or null when it was not made by this server.
async function ticketOfToken(token: unknown): Promise<number | null> {
  const [idText, sig] = String(token || "").split(".");
  const ticketId = Number(idText);
  if (!Number.isInteger(ticketId) || ticketId === 0 || !sig) return null;
  const want = Buffer.from(await signTicket(ticketId));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got) ? ticketId : null;
}

function qrLink(req: Request, deps: Deps, token: string): string {
  const tenant = currentTenant()?.slug;
  const other = tenant && tenant !== homeCompanySlug() ? `&tenant=${encodeURIComponent(tenant)}` : "";
  return `${deps.publicBase(req)}/egg?c=${encodeURIComponent(token)}${other}`;
}

async function activePetOf(userId: string) {
  const [pet] = await db.select().from(pets)
    .where(and(eq(pets.userId, userId), eq(pets.isEgg, false), eq(pets.isActive, true), ne(pets.lifeStatus, "dead")))
    .orderBy(desc(pets.activatedAt), desc(pets.id)).limit(1);
  return pet || null;
}

// Gives EXP to a member's active pet. Returns the pet and its levels before / after, or null when the member has no living pet.
async function addPetExp(userId: string, amount: number, cfg: EggConfig) {
  const pet = await activePetOf(userId);
  if (!pet || amount === 0) return null;
  const curve = levelCurve(cfg);
  const before = levelOf(pet.exp || 0, curve);
  const [updated] = await db.update(pets).set({ exp: sql`GREATEST(0, ${pets.exp} + ${amount})`, updatedAt: new Date() }).where(eq(pets.id, pet.id)).returning({ exp: pets.exp });
  const after = levelOf(updated?.exp ?? 0, curve);
  if (after.level > before.level) {
    const lang = await userLang(userId);
    await sendRebornUserNotification(userId, {
      type: "pet_level_up",
      title: pick(lang, { en: "Level up!", zh: "升级啦！", id: "Naik level!" }),
      body: pick(lang, { en: "Your pet reached level {n}!", zh: "你的宠物升到 {n} 级了！", id: "Hewanmu naik ke level {n}!" }, { n: after.level }),
      data: { path: "/pet" },
    }).catch(() => undefined);
  }
  return { petId: pet.id, before, after };
}

// A bill rung up at staff price or at cost. The POS only saves the staff member's id when one was picked, so the wording of the discount
// reason is read as well (it is written by atCostLabel in rebornGame.ts).
const STAFF_BILL_REASON = /staff price|at cost|staff discount/i;
const isStaffBill = (ticket: { staffPriceMode: string | null; discountReason: string | null }) =>
  !!ticket.staffPriceMode || STAFF_BILL_REASON.test(ticket.discountReason || "");

// Called once a bill is paid: makes the bill's claim row (the egg to scan, and the EXP) and pays the EXP at once when a member
// is tagged on the bill. `staffBill` is what the pay request knew; a staff bill gets a voided row so a later reprint cannot make
// it an egg. Never throws, so a problem here can never stop a payment.
export async function recordSpend(ticketId: number, staffBill = false): Promise<void> {
  try {
    const cfg = await loadEggConfig();
    if (!cfg.on) return;
    const [ticket] = await db.select().from(posTickets).where(eq(posTickets.id, ticketId));
    if (!ticket || ticket.status !== "paid") return;
    const paidAgo = Date.now() - new Date(ticket.paidAt || ticket.createdAt || Date.now()).getTime();
    if (paidAgo > cfg.claimDays * DAY_MS) return; // an old bill can no longer earn an egg or EXP
    const amount = spendOf({ subtotal: Number(ticket.subtotal), discount: Number(ticket.discount) });
    if ((staffBill || isStaffBill(ticket)) && !cfg.staffBills) {
      await db.insert(eggClaims).values({ ticketId, orderNo: ticket.orderNo, memberId: ticket.memberId || null, tier: null, amount, exp: 0, status: "void" }).onConflictDoNothing();
      return;
    }
    const tier = eggTierFor(amount, cfg);
    const exp = expFor(amount, cfg);
    if (!tier && exp <= 0) return;
    const [claim] = await db.insert(eggClaims).values({
      ticketId, orderNo: ticket.orderNo, memberId: ticket.memberId || null, tier, amount, exp,
      expiresAt: new Date(Date.now() + cfg.claimDays * DAY_MS),
    }).onConflictDoNothing().returning();
    if (claim && ticket.memberId && exp > 0) await payClaimExp(claim.id, ticket.memberId, exp, cfg);
  } catch (error) { console.error("[puzzleEggs] recordSpend", error); }
}

async function payClaimExp(claimId: number, userId: string, exp: number, cfg: EggConfig) {
  const given = await addPetExp(userId, exp, cfg);
  if (given) await db.update(eggClaims).set({ expPetId: given.petId }).where(eq(eggClaims.id, claimId));
  return given;
}

// A refunded or cancelled bill: its unclaimed egg is withdrawn, and EXP it gave comes back off the pet.
export async function voidSpend(ticketId: number): Promise<void> {
  try {
    const [claim] = await db.select().from(eggClaims).where(eq(eggClaims.ticketId, ticketId));
    if (!claim) return;
    if (claim.expPetId && claim.exp > 0) {
      await db.update(pets).set({ exp: sql`GREATEST(0, ${pets.exp} - ${claim.exp})` }).where(eq(pets.id, claim.expPetId));
    }
    await db.update(eggClaims).set({ status: claim.status === "claimed" ? "claimed" : "void", expPetId: null }).where(eq(eggClaims.id, claim.id));
  } catch (error) { console.error("[puzzleEggs] voidSpend", error); }
}

// The refund was undone: the egg can be scanned again and the EXP goes back to whoever had it.
export async function restoreSpend(ticketId: number): Promise<void> {
  try {
    const [claim] = await db.select().from(eggClaims).where(eq(eggClaims.ticketId, ticketId));
    if (!claim) return;
    const cfg = await loadEggConfig();
    const owner = claim.claimedBy || claim.memberId;
    if (claim.status === "void") await db.update(eggClaims).set({ status: "open" }).where(eq(eggClaims.id, claim.id));
    if (owner && claim.exp > 0 && !claim.expPetId && (claim.status !== "void" || claim.memberId)) await payClaimExp(claim.id, owner, claim.exp, cfg);
  } catch (error) { console.error("[puzzleEggs] restoreSpend", error); }
}

const prizeView = (p: typeof puzzlePrizes.$inferSelect) => ({ id: p.id, tier: p.tier, name: p.name, imageUrl: p.imageUrl, emoji: p.emoji, pieceCount: p.pieceCount || 4 });

async function notifyWin(userId: string, name: string, auto: boolean) {
  const lang = await userLang(userId);
  await sendRebornUserNotification(userId, {
    type: "puzzle_win",
    title: pick(lang, { en: "You won a prize! 🎉", zh: "你赢得了奖品！🎉", id: "Kamu memenangkan hadiah! 🎉" }),
    body: auto
      ? pick(lang, { en: "{name} is now in your pet home.", zh: "{name} 已放入你的宠物小屋。", id: "{name} sudah ada di rumah hewanmu." }, { name })
      : pick(lang, { en: "{name}: show it to our staff to redeem.", zh: "{name}：出示给员工即可兑换。", id: "{name}: tunjukkan ke staf untuk menukarkannya." }, { name }),
    data: { path: "/puzzle" },
  }).catch(() => undefined);
}

type OpenResult =
  | { error: "notFound" | "notReady" | "opened" | "noPrizes" }
  | { prize: ReturnType<typeof prizeView>; slot: number; isNew: boolean; pieces: Pieces; wins: number; wonNames: string[]; autoGiven: string[] };

// Opens a hatched egg: one piece of one prize of its kind. Everything happens in one transaction, so a double tap or a failure never
// uses the egg up without giving the piece.
async function openEgg(userId: string, eggId: number): Promise<OpenResult> {
  return db.transaction(async (tx) => {
    const [egg] = await tx.select().from(petEggs).where(and(eq(petEggs.id, eggId), eq(petEggs.userId, userId))).for("update");
    if (!egg) return { error: "notFound" as const };
    if (egg.openedAt) return { error: "opened" as const };
    if (egg.hatchAt.getTime() > Date.now()) return { error: "notReady" as const };

    const [source] = egg.claimId ? await tx.select({ orderNo: eggClaims.orderNo }).from(eggClaims).where(eq(eggClaims.id, egg.claimId)) : [];
    if (source?.orderNo === TEST_ORDER_NO) {
      const sample = (await tx.select().from(puzzlePrizes).where(and(eq(puzzlePrizes.tier, egg.tier), eq(puzzlePrizes.active, true))))[0];
      const slot = slotFromRoll(Math.random(), sample?.pieceCount || 4);
      await tx.update(petEggs).set({ openedAt: new Date() }).where(eq(petEggs.id, egg.id));
      const shown = sample ? prizeView(sample) : { id: 0, tier: egg.tier, name: "Test egg", imageUrl: null, emoji: "🎁", pieceCount: 4 };
      return { prize: shown, slot, isNew: true, pieces: addPiece([], slot, sample?.pieceCount || 4).pieces, wins: 0, wonNames: [], autoGiven: [] };
    }

    const excluded = new Set<number>();
    for (let attempt = 0; attempt < MAX_PICK_TRIES; attempt++) {
      const rows = (await tx.select().from(puzzlePrizes).where(and(eq(puzzlePrizes.tier, egg.tier), eq(puzzlePrizes.active, true)))).filter((p) => !excluded.has(p.id));
      const prize = pickPrize(rows.map((p) => ({ ...p, left: p.stockLimit === null ? null : Math.max(0, p.stockLimit - p.wonCount) })), Math.random());
      if (!prize) return { error: "noPrizes" as const };

      await tx.insert(puzzlePieces).values({ userId, prizeId: prize.id }).onConflictDoNothing();
      const [held] = await tx.select().from(puzzlePieces).where(and(eq(puzzlePieces.userId, userId), eq(puzzlePieces.prizeId, prize.id))).for("update");
      const count = prize.pieceCount || 4;
      const slot = slotFromRoll(Math.random(), count);
      const result = addPiece(readPieces(held.counts, [held.p1, held.p2, held.p3, held.p4], count), slot, count);

      if (result.wins > 0 && prize.stockLimit !== null) {
        const [fresh] = await tx.select({ won: puzzlePrizes.wonCount }).from(puzzlePrizes).where(eq(puzzlePrizes.id, prize.id)).for("update");
        if (fresh.won + result.wins > prize.stockLimit) { excluded.add(prize.id); continue; }
      }

      await tx.update(puzzlePieces).set({ counts: JSON.stringify(result.pieces), p1: result.pieces[0] || 0, p2: result.pieces[1] || 0, p3: result.pieces[2] || 0, p4: result.pieces[3] || 0, setsWon: held.setsWon + result.wins, updatedAt: new Date() })
        .where(eq(puzzlePieces.id, held.id));
      await tx.update(petEggs).set({ openedAt: new Date(), prizeId: prize.id, slot, won: result.wins > 0 }).where(eq(petEggs.id, egg.id));

      const wonNames: string[] = [];
      const autoGiven: string[] = [];
      if (result.wins > 0) {
        await tx.update(puzzlePrizes).set({ wonCount: sql`${puzzlePrizes.wonCount} + ${result.wins}` }).where(eq(puzzlePrizes.id, prize.id));
        for (let i = 0; i < result.wins; i++) {
          const given = prize.homeItemId ? await grantHomeItem(userId, prize.homeItemId) : false;
          await tx.insert(puzzleWins).values({
            userId, prizeId: prize.id, prizeName: prize.name,
            status: prize.homeItemId ? "redeemed" : "pending", redeemedAt: prize.homeItemId ? new Date() : null, adminId: prize.homeItemId ? "auto" : null,
          });
          wonNames.push(prize.name);
          if (given) autoGiven.push(prize.name);
        }
      }
      return { prize: prizeView(prize), slot, isNew: result.isNew, pieces: result.pieces, wins: result.wins, wonNames, autoGiven };
    }
    return { error: "noPrizes" as const };
  });
}

const rank = (cfg: EggConfig, exp: number) => levelOf(exp, levelCurve(cfg));

export function registerPuzzleRoutes(app: Express, deps: Deps) {
  const { requireAdmin, requireStaff, logAdmin } = deps;
  const failed = (req: Request, res: Response, where: string, error: unknown) => {
    console.error(`[puzzleEggs] ${where}`, error);
    return res.status(500).json({ message: tr(req, { en: "Something went wrong. Please try again.", zh: "出错了，请重试。", id: "Terjadi kesalahan. Silakan coba lagi." }) });
  };

  // ── Staff: the egg QR of a paid bill (also for printing it again) ──
  app.post("/api/reborn/pos/orders/:id/egg-qr", requireStaff(async (req, res) => {
    try {
      const ticketId = Number(req.params.id);
      if (req.query.auto === "1" && !(await loadEggConfig()).autoPrint) return res.json({ eligible: false, skipped: true });
      await recordSpend(ticketId);
      const [claim] = await db.select().from(eggClaims).where(eq(eggClaims.ticketId, ticketId));
      if (!claim || claim.status === "void") return res.json({ eligible: false });
      const token = await tokenFor(ticketId);
      res.json({ eligible: true, tier: claim.tier, amount: claim.amount, exp: claim.exp, status: claim.status, qr: qrLink(req, deps, token), expiresAt: claim.expiresAt });
    } catch (error) { failed(req, res, "egg-qr", error); }
  }));

  // ── Staff: a test egg of any kind to print and try (hatches in 2 minutes, gives no prize) ──
  app.post("/api/reborn/pos/egg-test", requireStaff(async (req, res) => {
    try {
      const tier = String(req.body?.tier || "");
      if (!(EGG_TIERS as readonly string[]).includes(tier)) return res.status(400).json({ message: tr(req, { en: "Pick an egg kind.", zh: "请选择蛋的种类。", id: "Pilih jenis telur." }) });
      const ticketId = -randomInt(1, MAX_TICKET_ID);
      const expiresAt = new Date(Date.now() + DAY_MS);
      await db.insert(eggClaims).values({ ticketId, orderNo: TEST_ORDER_NO, memberId: null, tier, amount: 0, exp: 0, status: "open", expiresAt });
      res.json({ tier, qr: qrLink(req, deps, await tokenFor(ticketId)), expiresAt });
    } catch (error) { failed(req, res, "egg-test", error); }
  }));

  // ── Member: scan the receipt QR ──
  app.post("/api/reborn/egg/claim", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const cfg = await loadEggConfig();
      const ticketId = await ticketOfToken(req.body?.token);
      if (!ticketId) return res.status(400).json({ code: "invalid", message: tr(req, { en: "This QR code is not valid.", zh: "此二维码无效。", id: "Kode QR ini tidak valid." }) });
      const [claim] = await db.select().from(eggClaims).where(eq(eggClaims.ticketId, ticketId));
      const isTest = ticketId < 0;
      const [ticket] = claim && !isTest ? await db.select({ status: posTickets.status }).from(posTickets).where(eq(posTickets.id, ticketId)) : [];
      if (!claim || claim.status === "void" || (!isTest && ticket?.status !== "paid")) return res.status(400).json({ code: "invalid", message: tr(req, { en: "This receipt has no egg.", zh: "这张收据没有蛋。", id: "Struk ini tidak punya telur." }) });
      if (claim.status === "claimed") return res.status(400).json({ code: "used", message: tr(req, { en: "This QR code was already used.", zh: "此二维码已被使用。", id: "Kode QR ini sudah dipakai." }) });
      if (claim.expiresAt && claim.expiresAt.getTime() < Date.now()) return res.status(400).json({ code: "expired", message: tr(req, { en: "This QR code has expired.", zh: "此二维码已过期。", id: "Kode QR ini sudah kedaluwarsa." }) });
      if (claim.memberId && claim.memberId !== userId) return res.status(403).json({ code: "other", message: tr(req, { en: "This receipt belongs to another member.", zh: "这张收据属于其他会员。", id: "Struk ini milik member lain." }) });

      const now = new Date();
      const egg = await db.transaction(async (tx) => {
        const [taken] = await tx.update(eggClaims).set({ status: "claimed", claimedBy: userId, claimedAt: now })
          .where(and(eq(eggClaims.id, claim.id), eq(eggClaims.status, "open"))).returning();
        if (!taken) return "used" as const;
        if (!claim.tier) return null;
        const [row] = await tx.insert(petEggs).values({ userId, claimId: claim.id, tier: claim.tier, startedAt: now, hatchAt: isTest ? new Date(now.getTime() + TEST_HATCH_MS) : hatchAtFor(claim.tier as EggTier, now, cfg) }).returning();
        return row;
      });
      if (egg === "used") return res.status(400).json({ code: "used", message: tr(req, { en: "This QR code was already used.", zh: "此二维码已被使用。", id: "Kode QR ini sudah dipakai." }) });

      let levelAfter: number | null = null;
      if (claim.exp > 0 && !claim.expPetId) levelAfter = (await payClaimExp(claim.id, userId, claim.exp, cfg))?.after.level ?? null;
      res.json({
        egg: egg ? { id: egg.id, tier: egg.tier, hatchAt: egg.hatchAt } : null, exp: claim.exp, level: levelAfter,
        message: egg
          ? tr(req, { en: "You got a {tier} egg! It hatches soon.", zh: "你获得了一颗{tier}蛋！很快就会孵化。", id: "Kamu mendapat telur {tier}! Segera menetas." }, { tier: tierWord(reqLang(req), claim.tier!) })
          : tr(req, { en: "Added {n} EXP to your pet.", zh: "已为你的宠物增加 {n} 经验。", id: "Menambah {n} EXP untuk hewanmu." }, { n: claim.exp }),
      });
    } catch (error) { failed(req, res, "claim", error); }
  });

  // ── Member: open a hatched egg ──
  app.post("/api/reborn/eggs/:id/open", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const result = await openEgg(userId, Number(req.params.id));
      if ("error" in result) {
        const text = {
          notFound: tr(req, { en: "Egg not found.", zh: "找不到这颗蛋。", id: "Telur tidak ditemukan." }),
          opened: tr(req, { en: "This egg was already opened.", zh: "这颗蛋已经打开过了。", id: "Telur ini sudah dibuka." }),
          notReady: tr(req, { en: "This egg has not hatched yet.", zh: "这颗蛋还没孵化。", id: "Telur ini belum menetas." }),
          noPrizes: tr(req, { en: "No prizes are set up for this egg yet. Please try again later.", zh: "这颗蛋还没有设置奖品，请稍后再试。", id: "Hadiah untuk telur ini belum disiapkan. Coba lagi nanti." }),
        }[result.error];
        return res.status(result.error === "notFound" ? 404 : 400).json({ code: result.error, message: text });
      }
      for (const name of result.wonNames) await notifyWin(userId, name, result.autoGiven.includes(name));
      res.json(result);
    } catch (error) { failed(req, res, "open", error); }
  });

  // ── Member: my eggs, pieces, prizes and pet level ──
  app.get("/api/reborn/puzzle/me", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const cfg = await loadEggConfig();
      const [pet, eggs, prizes, held, wins] = await Promise.all([
        activePetOf(userId),
        db.select().from(petEggs).where(eq(petEggs.userId, userId)).orderBy(desc(petEggs.id)).limit(60),
        db.select().from(puzzlePrizes).where(eq(puzzlePrizes.active, true)).orderBy(asc(puzzlePrizes.sortOrder), asc(puzzlePrizes.id)),
        db.select().from(puzzlePieces).where(eq(puzzlePieces.userId, userId)),
        db.select().from(puzzleWins).where(eq(puzzleWins.userId, userId)).orderBy(desc(puzzleWins.id)).limit(RECENT_WINS),
      ]);
      const heldBy = new Map(held.map((h) => [h.prizeId, h]));
      const prizeById = new Map(prizes.map((p) => [p.id, p]));
      const now = Date.now();
      const waiting = eggs.filter((e) => !e.openedAt).map((e) => ({ id: e.id, tier: e.tier, startedAt: e.startedAt, hatchAt: e.hatchAt, ready: e.hatchAt.getTime() <= now }));
      const opened = eggs.filter((e) => e.openedAt).slice(0, RECENT_EGGS).map((e) => ({ id: e.id, tier: e.tier, openedAt: e.openedAt, slot: e.slot, won: !!e.won, prize: e.prizeId ? prizeById.get(e.prizeId)?.name || null : null }));
      res.json({
        on: cfg.on,
        rules: { minSpend: cfg.minSpend, bronzeMax: cfg.bronzeMax, silverMax: cfg.silverMax, rainbowFrom: cfg.rainbowFrom, hatchHours: cfg.hatchHours, rpPerExp: cfg.rpPerExp },
        pet: pet ? { id: pet.id, name: pet.name, gender: pet.gender, ...rank(cfg, pet.exp || 0) } : null,
        eggs: waiting, opened,
        prizes: prizes.map((p) => {
          const h = heldBy.get(p.id);
          return { ...prizeView(p), pieces: readPieces(h?.counts, h ? [h.p1, h.p2, h.p3, h.p4] : [], p.pieceCount || 4), setsWon: h?.setsWon || 0, soldOut: p.stockLimit !== null && p.wonCount >= p.stockLimit };
        }),
        wins: wins.map((w) => ({ id: w.id, prizeId: w.prizeId, name: w.prizeName, status: w.status, createdAt: w.createdAt, redeemedAt: w.redeemedAt })),
      });
    } catch (error) { failed(req, res, "me", error); }
  });

  // ── Member: the pet ranking ──
  app.get("/api/reborn/pet-ranking", requireAuth, async (req, res) => {
    try {
      const userId = getUserId(req)!;
      const cfg = await loadEggConfig();
      const curve = levelCurve(cfg);
      const result: any = await db.execute(sql`
        SELECT * FROM (
          SELECT DISTINCT ON (p.user_id) p.id AS "petId", p.user_id AS "userId", p.name AS "petName", p.gender, p.exp,
            u.first_name AS "firstName", (CASE WHEN u.username LIKE '%@%' THEN NULL ELSE u.username END) AS username
          FROM pets p JOIN users u ON u.id = p.user_id
          WHERE p.is_egg = false AND p.is_active = true AND p.life_status <> 'dead'
          ORDER BY p.user_id, p.exp DESC, p.id
        ) best ORDER BY exp DESC, "petId" ASC`);
      const all = (result.rows || result) as any[];
      const top = all.slice(0, RANKING_SIZE);
      const worn = await wornByPet(top.map((r) => ({ userId: r.userId, petId: r.petId })));
      const mine = all.findIndex((r) => r.userId === userId);
      const row = (r: any, index: number) => ({
        rank: index + 1, userId: r.userId, name: r.firstName || r.username || "—", petId: r.petId, petName: r.petName, gender: r.gender,
        ...levelOf(Number(r.exp) || 0, curve), worn: worn.get(r.petId) || {}, isMe: r.userId === userId,
      });
      const mineRow = mine >= 0 ? row(all[mine], mine) : null;
      res.json({ maxLevel: MAX_PET_LEVEL, total: all.length, rows: top.map(row), me: mineRow && mine >= RANKING_SIZE ? { ...mineRow, worn: (await wornByPet([{ userId, petId: mineRow.petId }])).get(mineRow.petId) || {} } : null });
    } catch (error) { failed(req, res, "ranking", error); }
  });

  // ── Staff: prizes waiting to be handed over ──
  app.get("/api/reborn/admin/puzzle/wins", requireStaff(async (req, res) => {
    try {
      const status = req.query.status === "redeemed" ? "redeemed" : "pending";
      const rows = await db.select({ id: puzzleWins.id, userId: puzzleWins.userId, prizeId: puzzleWins.prizeId, name: puzzleWins.prizeName, status: puzzleWins.status, createdAt: puzzleWins.createdAt, redeemedAt: puzzleWins.redeemedAt, hasPhoto: sql<boolean>`${puzzleWins.photoUrl} IS NOT NULL`, firstName: users.firstName, username: users.username, phone: users.phoneNumber })
        .from(puzzleWins).leftJoin(users, eq(users.id, puzzleWins.userId)).where(eq(puzzleWins.status, status)).orderBy(desc(puzzleWins.id)).limit(200);
      res.json({ wins: rows.map((r) => ({ ...r, member: r.firstName || (r.username && !r.username.includes("@") ? r.username : "") || "—" })) });
    } catch (error) { failed(req, res, "wins", error); }
  }));

  // ── Members: the winners album (photos taken when a prize was handed over: "someone got this") ──
  app.get("/api/reborn/puzzle/album", requireAuth, async (req, res) => {
    try {
      const rows = await db.select({ id: puzzleWins.id, name: puzzleWins.prizeName, redeemedAt: puzzleWins.redeemedAt, firstName: users.firstName, username: users.username })
        .from(puzzleWins).leftJoin(users, eq(users.id, puzzleWins.userId))
        .where(and(eq(puzzleWins.status, "redeemed"), sql`${puzzleWins.photoUrl} IS NOT NULL`)).orderBy(desc(puzzleWins.redeemedAt)).limit(ALBUM_SIZE);
      res.set("Cache-Control", "no-store").json({ items: rows.map((r) => ({ id: r.id, prize: r.name || "", member: r.firstName || (r.username && !r.username.includes("@") ? r.username : "") || "—", at: r.redeemedAt })) });
    } catch (error) { failed(req, res, "album", error); }
  });
  app.get("/api/reborn/puzzle/album/:id/photo", requireAuth, async (req, res) => {
    try {
      const [win] = await db.select({ photo: puzzleWins.photoUrl }).from(puzzleWins).where(and(eq(puzzleWins.id, Number(req.params.id)), eq(puzzleWins.status, "redeemed"))).limit(1);
      const match = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(win?.photo || "");
      if (!match) return res.status(404).end();
      res.set({ "Content-Type": match[1], "Cache-Control": "private, max-age=86400" }).send(Buffer.from(match[2], "base64"));
    } catch (error) { failed(req, res, "album", error); }
  });

  app.post("/api/reborn/admin/puzzle/wins/:id/redeem", requireStaff(async (req, res) => {
    try {
      const staffId = getUserId(req)!;
      const winId = Number(req.params.id);
      const photo = String(req.body?.photo || "");
      const hasPhoto = PHOTO_URL.test(photo) && photo.length <= MAX_PHOTO_CHARS;
      if (photo && !hasPhoto) return res.status(400).json({ message: tr(req, { en: "That photo is too big or not a picture. Take it again.", zh: "照片太大或不是图片，请重新拍摄。", id: "Foto terlalu besar atau bukan gambar. Ambil lagi." }) });
      const [win] = await db.update(puzzleWins).set({ status: "redeemed", redeemedAt: new Date(), adminId: staffId, ...(hasPhoto ? { photoUrl: photo } : {}) })
        .where(and(eq(puzzleWins.id, winId), eq(puzzleWins.status, "pending"))).returning();
      if (!win) return res.status(400).json({ message: tr(req, { en: "This prize was already handed over.", zh: "这个奖品已经兑换过了。", id: "Hadiah ini sudah diserahkan." }) });
      const [prize] = await db.select().from(puzzlePrizes).where(eq(puzzlePrizes.id, win.prizeId));
      if (prize?.productId) {
        const moved = await deps.moveStock(prize.productId, -1, "adjustment", `Puzzle prize: ${prize.name}`, staffId);
        const [product] = await db.select({ cost: posProducts.cost }).from(posProducts).where(eq(posProducts.id, prize.productId));
        const cost = Number(product?.cost) || 0;
        if (moved && cost > 0) await db.insert(ledgerEntries).values({ kind: "expense", category: "loss", amount: String(cost), note: `Puzzle prize handed over: ${prize.name}`, refType: "puzzle_prize", refId: String(win.id), userId: staffId });
      }
      await logAdmin(req, { targetUserId: win.userId, targetType: "puzzle_win", targetId: String(win.id), action: "redeem", entityType: "puzzle", description: `Handed over puzzle prize "${win.prizeName}"` });
      res.json({ ok: true });
    } catch (error) { failed(req, res, "redeem", error); }
  }));

  // ── Admin: settings, prizes, pet levels ──
  app.get("/api/reborn/admin/puzzle/config", requireAdmin(async (_req, res) => {
    const cfg = await loadEggConfig();
    res.json({ config: cfg, curve: levelCurve(cfg), tiers: EGG_TIERS, maxLevel: MAX_PET_LEVEL });
  }));

  app.put("/api/reborn/admin/puzzle/config", requireAdmin(async (req, res) => {
    try {
      const cfg = cleanEggConfig(req.body?.config);
      await saveSetting(CONFIG_KEY, JSON.stringify(cfg));
      await logAdmin(req, { targetType: "puzzle_config", action: "update", entityType: "settings", newValues: cfg, description: "Changed egg and pet level settings" });
      res.json({ config: cfg, curve: levelCurve(cfg) });
    } catch (error) { failed(req, res, "config", error); }
  }));

  const cleanPrize = (req: Request, body: any) => {
    const name = String(body?.name || "").trim().slice(0, 120);
    const tier = String(body?.tier || "");
    if (!name || !(EGG_TIERS as readonly string[]).includes(tier)) return { error: tr(req, { en: "Give the prize a name and an egg kind.", zh: "请填写奖品名称并选择蛋的种类。", id: "Isi nama hadiah dan jenis telur." }) };
    const limit = body?.stockLimit === "" || body?.stockLimit === null || body?.stockLimit === undefined ? null : Math.max(0, Math.floor(Number(body.stockLimit)) || 0);
    const homeItemId = String(body?.homeItemId || "").trim() || null;
    if (homeItemId && !PET_CATALOG.some((i) => i.id === homeItemId)) return { error: tr(req, { en: "That pet-home item does not exist.", zh: "没有这个宠物小屋物品。", id: "Barang rumah hewan itu tidak ada." }) };
    return {
      values: {
        tier, name, imageUrl: String(body?.imageUrl || "").trim() || null, emoji: String(body?.emoji || "").trim().slice(0, 8) || null,
        weight: Math.max(0, Math.min(1_000_000, Math.floor(Number(body?.weight)) || 0)), stockLimit: limit, homeItemId, pieceCount: cleanPieceCount(body?.pieceCount),
        productId: Number(body?.productId) > 0 ? Math.floor(Number(body.productId)) : null, active: body?.active !== false,
        sortOrder: Math.floor(Number(body?.sortOrder)) || 0,
      },
    };
  };

  app.get("/api/reborn/admin/puzzle/prizes", requireAdmin(async (_req, res) => {
    const rows = await db.select().from(puzzlePrizes).orderBy(asc(puzzlePrizes.tier), asc(puzzlePrizes.sortOrder), asc(puzzlePrizes.id));
    const items = PET_CATALOG.filter((i) => !i.hidden).map((i) => ({ id: i.id, name: i.name, emoji: i.emoji, kind: i.kind }));
    res.json({ prizes: rows, homeItems: items });
  }));

  app.post("/api/reborn/admin/puzzle/prizes", requireAdmin(async (req, res) => {
    try {
      const clean = cleanPrize(req, req.body);
      if ("error" in clean) return res.status(400).json({ message: clean.error });
      const [row] = await db.insert(puzzlePrizes).values(clean.values).returning();
      await logAdmin(req, { targetType: "puzzle_prize", targetId: String(row.id), action: "create", entityType: "puzzle", newValues: clean.values, description: `Added puzzle prize "${row.name}" (${row.tier})` });
      res.json({ prize: row });
    } catch (error) { failed(req, res, "prize-create", error); }
  }));

  app.patch("/api/reborn/admin/puzzle/prizes/:id", requireAdmin(async (req, res) => {
    try {
      const id = Number(req.params.id);
      const [old] = await db.select().from(puzzlePrizes).where(eq(puzzlePrizes.id, id));
      if (!old) return res.status(404).json({ message: tr(req, { en: "Prize not found.", zh: "找不到奖品。", id: "Hadiah tidak ditemukan." }) });
      const clean = cleanPrize(req, { ...old, ...req.body });
      if ("error" in clean) return res.status(400).json({ message: clean.error });
      if (clean.values.pieceCount !== old.pieceCount) {
        const [used] = await db.select({ n: sql<number>`count(*)::int` }).from(puzzlePieces).where(eq(puzzlePieces.prizeId, id));
        if (used?.n) return res.status(400).json({ message: tr(req, { en: "Members already hold pieces of this puzzle, so its number of pieces cannot change. Add it again as a new prize.", zh: "已有会员持有这个拼图的碎片，无法更改碎片数量。请新增一个奖品。", id: "Anggota sudah memegang kepingan puzzle ini, jadi jumlah kepingan tidak bisa diubah. Tambahkan sebagai hadiah baru." }) });
      }
      const [row] = await db.update(puzzlePrizes).set(clean.values).where(eq(puzzlePrizes.id, id)).returning();
      await logAdmin(req, { targetType: "puzzle_prize", targetId: String(id), action: "update", entityType: "puzzle", oldValues: old, newValues: clean.values, description: `Changed puzzle prize "${row.name}"` });
      res.json({ prize: row });
    } catch (error) { failed(req, res, "prize-update", error); }
  }));

  // A prize members already hold pieces of is switched off, never deleted (their pieces and wins keep pointing at it).
  app.delete("/api/reborn/admin/puzzle/prizes/:id", requireAdmin(async (req, res) => {
    try {
      const id = Number(req.params.id);
      const [used] = await db.select({ n: sql<number>`count(*)::int` }).from(puzzlePieces).where(eq(puzzlePieces.prizeId, id));
      if ((used?.n || 0) > 0) await db.update(puzzlePrizes).set({ active: false }).where(eq(puzzlePrizes.id, id));
      else await db.delete(puzzlePrizes).where(eq(puzzlePrizes.id, id));
      await logAdmin(req, { targetType: "puzzle_prize", targetId: String(id), action: "delete", entityType: "puzzle", description: `Removed puzzle prize #${id}${used?.n ? " (switched off — members hold pieces)" : ""}` });
      res.json({ ok: true, switchedOff: (used?.n || 0) > 0 });
    } catch (error) { failed(req, res, "prize-delete", error); }
  }));

  // Pet management: every member's pet with its EXP and level.
  app.get("/api/reborn/admin/puzzle/pets", requireAdmin(async (req, res) => {
    try {
      const cfg = await loadEggConfig();
      const curve = levelCurve(cfg);
      const search = String(req.query.search || "").trim().toLowerCase();
      const rows: any = await db.execute(sql`
        SELECT p.id, p.user_id AS "userId", p.name, p.gender, p.exp, p.life_status AS "lifeStatus",
          u.first_name AS "firstName", u.last_name AS "lastName", u.username, u.phone_number AS phone
        FROM pets p JOIN users u ON u.id = p.user_id
        WHERE p.is_egg = false AND p.is_active = true
          ${search ? sql`AND (lower(coalesce(u.first_name,'') || ' ' || coalesce(u.last_name,'') || ' ' || coalesce(u.username,'') || ' ' || coalesce(u.phone_number,'') || ' ' || p.name) LIKE ${`%${search}%`})` : sql``}
        ORDER BY p.exp DESC, p.id ASC LIMIT ${ADMIN_PET_LIST}`);
      res.json({ pets: ((rows.rows || rows) as any[]).map((r) => ({ ...r, ...levelOf(Number(r.exp) || 0, curve) })) });
    } catch (error) { failed(req, res, "admin-pets", error); }
  }));

  app.post("/api/reborn/admin/puzzle/pets/:id/exp", requireAdmin(async (req, res) => {
    try {
      const id = Number(req.params.id);
      const cfg = await loadEggConfig();
      const curve = levelCurve(cfg);
      const [pet] = await db.select().from(pets).where(eq(pets.id, id));
      if (!pet) return res.status(404).json({ message: tr(req, { en: "Pet not found.", zh: "找不到宠物。", id: "Hewan tidak ditemukan." }) });
      const body = req.body || {};
      let exp = pet.exp || 0;
      if (body.level !== undefined && body.level !== "") exp = expForLevel(Number(body.level), curve);
      else if (body.exp !== undefined && body.exp !== "") exp = Math.max(0, Math.floor(Number(body.exp)) || 0);
      else if (body.add !== undefined && body.add !== "") exp = Math.max(0, exp + (Math.floor(Number(body.add)) || 0));
      else return res.status(400).json({ message: tr(req, { en: "Type a level, an EXP number or an amount to add.", zh: "请输入等级、经验值或要增加的数量。", id: "Isi level, jumlah EXP, atau jumlah tambahan." }) });
      await db.update(pets).set({ exp, updatedAt: new Date() }).where(eq(pets.id, id));
      const after = levelOf(exp, curve);
      await logAdmin(req, { targetUserId: pet.userId, targetType: "pet", targetId: String(id), action: "set_exp", entityType: "pet", oldValues: { exp: pet.exp }, newValues: { exp }, description: `Pet ${pet.name}: EXP ${pet.exp || 0} → ${exp} (level ${after.level})` });
      res.json({ id, ...after });
    } catch (error) { failed(req, res, "admin-pet-exp", error); }
  }));
}

function tierWord(lang: "en" | "zh" | "id", tier: string): string {
  const words: Record<string, { en: string; zh: string; id: string }> = {
    bronze: { en: "bronze", zh: "青铜", id: "perunggu" }, silver: { en: "silver", zh: "白银", id: "perak" },
    gold: { en: "gold", zh: "黄金", id: "emas" }, rainbow: { en: "rainbow", zh: "彩虹", id: "pelangi" },
  };
  return (words[tier] || { en: tier, zh: tier, id: tier })[lang];
}
