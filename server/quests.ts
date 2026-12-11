// Quest routes: members send a screenshot, staff approve or reject it. Approving puts the reward in the member's
// prizes (Spin › My prizes), where it is redeemed like any other prize.
import type { Express, Request, Response } from "express";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { appSettings, questClaims, spinResults, users } from "@shared/schema";
import { QUEST_KEYS, cleanProof, cleanQuestConfig, defaultQuestConfig, isQuestKey, isQuestOpen, type QuestConfig } from "@shared/quests";
import { db } from "./db";
import { getUserId, requireAuth } from "./multiAuth";
import { homeCompanySlug } from "./tenantContext";
import { pick, tr, type Lang } from "./i18n";

const SETTINGS_KEY = "quests";
const REBORN_SLUG = "reborn-wave-group";
const MAX_PENDING_SHOWN = 50;

type Handler = (req: Request, res: Response) => Promise<any>;
type LangText = (lang: Lang) => { title: string; body: string };

export interface QuestDeps {
  requireStaff: (handler: Handler) => Handler;
  requireAdmin: (handler: Handler) => Handler;
  companyId: (req: Request) => Promise<number>;
  isAdmin: (req: Request) => Promise<boolean>;
  isFeatureOff: () => Promise<boolean>;
  nameOf: (user: any) => string;
  notifyMember: (userId: string, text: LangText, path: string) => Promise<unknown>;
  notifyStaff: (text: LangText, path: string) => Promise<unknown>;
  log: (req: Request, entry: { targetUserId: string; targetId: string; action: string; description: string }) => Promise<unknown>;
}

async function questConfig(): Promise<QuestConfig> {
  const base = defaultQuestConfig(homeCompanySlug() === REBORN_SLUG);
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, SETTINGS_KEY)).limit(1);
  try { return cleanQuestConfig(JSON.parse(row?.value || "{}"), base); } catch { return base; }
}

const alreadySent = { en: "You already sent this quest.", zh: "这个任务你已经提交过了。", id: "Kamu sudah mengirim misi ini." };

export function registerQuestRoutes(app: Express, deps: QuestDeps) {
  app.get("/api/reborn/quests", requireAuth, async (req, res) => {
    const config = await questConfig();
    const claims = await db.select({ questKey: questClaims.questKey, status: questClaims.status, reason: questClaims.reason })
      .from(questClaims)
      .where(and(eq(questClaims.companyId, await deps.companyId(req)), eq(questClaims.userId, getUserId(req)!)))
      .orderBy(desc(questClaims.id));
    const quests = QUEST_KEYS.filter((key) => isQuestOpen(config, key))
      .map((key) => ({ key, claim: claims.find((claim) => claim.questKey === key) || null }));
    res.json({ quests, reward: config.reward, googleUrl: config.googleUrl, instagramUrl: config.instagramUrl, tiktokUrl: config.tiktokUrl });
  });

  app.post("/api/reborn/quests/:key", requireAuth, async (req, res) => {
    const key = req.params.key;
    const config = await questConfig();
    if (!isQuestKey(key) || !isQuestOpen(config, key) || (await deps.isFeatureOff())) {
      return res.status(404).json({ message: tr(req, { en: "This quest is not open.", zh: "该任务未开放。", id: "Misi ini sedang tidak dibuka." }) });
    }
    const proof = cleanProof(req.body?.proof);
    if (!proof) return res.status(400).json({ message: tr(req, { en: "Add your screenshot first.", zh: "请先添加截图。", id: "Tambahkan tangkapan layar dulu." }) });
    const userId = getUserId(req)!;
    const companyId = await deps.companyId(req);
    // The unique index (one claim that is not rejected per member and quest) settles two taps at once.
    const [existing] = await db.select({ id: questClaims.id }).from(questClaims)
      .where(and(eq(questClaims.companyId, companyId), eq(questClaims.userId, userId), eq(questClaims.questKey, key), ne(questClaims.status, "rejected")))
      .limit(1);
    if (existing) return res.status(409).json({ message: tr(req, alreadySent) });
    const [claim] = await db.insert(questClaims).values({ companyId, userId, questKey: key, proof }).onConflictDoNothing().returning({ id: questClaims.id });
    if (!claim) return res.status(409).json({ message: tr(req, alreadySent) });
    deps.notifyStaff((lang) => ({
      title: pick(lang, { en: "📸 New quest to check", zh: "📸 有新任务待审核", id: "📸 Misi baru perlu dicek" }),
      body: pick(lang, { en: "Check it in Admin › Redemptions", zh: "请到管理后台 › 兑换审核", id: "Cek di Admin › Penukaran" }),
    }), "/reborn-admin").catch((error) => console.error("[quest] staff notice", error));
    res.json({ message: tr(req, { en: "Sent! Our team will check it.", zh: "已提交！我们的员工会审核。", id: "Terkirim! Tim kami akan mengecek." }) });
  });

  app.get("/api/reborn/admin/quest-claims", deps.requireStaff(async (req, res) => {
    const rows = await db.select().from(questClaims)
      .where(and(eq(questClaims.companyId, await deps.companyId(req)), eq(questClaims.status, "pending")))
      .orderBy(questClaims.id).limit(MAX_PENDING_SHOWN);
    const ids = Array.from(new Set(rows.map((row) => row.userId)));
    const members = ids.length ? await db.select().from(users).where(inArray(users.id, ids)) : [];
    const names = new Map(members.map((member) => [member.id, deps.nameOf(member)]));
    res.json(rows.map((row) => ({ id: row.id, questKey: row.questKey, proof: row.proof, createdAt: row.createdAt, memberName: names.get(row.userId) || "" })));
  }));

  app.post("/api/reborn/admin/quest-claims/:id", deps.requireStaff(async (req, res) => {
    const approve = req.body?.approve === true;
    const reason = String(req.body?.reason || "").trim().slice(0, 200);
    const reviewerId = getUserId(req)!;
    const companyId = await deps.companyId(req);
    const id = Number(req.params.id);
    const gone = () => res.status(409).json({ message: tr(req, { en: "Someone already checked this one.", zh: "这条已经被审核过了。", id: "Ini sudah dicek orang lain." }) });
    const [claim] = await db.select().from(questClaims).where(and(eq(questClaims.id, id), eq(questClaims.companyId, companyId)));
    if (!claim) return gone();
    if (claim.userId === reviewerId && !(await deps.isAdmin(req))) {
      return res.status(403).json({ message: tr(req, { en: "Ask someone else to check your own quest.", zh: "自己的任务需要别人审核。", id: "Minta orang lain mengecek misimu sendiri." }) });
    }
    const { reward } = await questConfig();
    const done = await db.transaction(async (tx) => {
      const [row] = await tx.update(questClaims)
        .set({ status: approve ? "approved" : "rejected", reason: approve ? null : reason || null, reviewedBy: reviewerId, reviewedAt: new Date() })
        .where(and(eq(questClaims.id, id), eq(questClaims.status, "pending")))
        .returning({ id: questClaims.id });
      if (!row) return false;
      if (approve) await tx.insert(spinResults).values({ userId: claim.userId, companyId, prizeLabel: reward, prizeType: "item", tokensSpent: 0, status: "unused" });
      return true;
    });
    if (!done) return gone();
    await deps.log(req, { targetUserId: claim.userId, targetId: String(id), action: approve ? "approve" : "reject", description: `${approve ? "Approved" : "Rejected"} quest "${claim.questKey}"${approve ? ` (${reward})` : ""}` });
    await deps.notifyMember(claim.userId, (lang) => (approve
      ? { title: pick(lang, { en: "🎉 Quest done!", zh: "🎉 任务完成！", id: "🎉 Misi selesai!" }), body: pick(lang, { en: "{reward} is in My prizes. Show it to staff.", zh: "{reward} 已放入“我的奖品”，出示给员工即可。", id: "{reward} ada di Hadiah Saya. Tunjukkan ke staf." }, { reward }) }
      : { title: pick(lang, { en: "Quest not accepted", zh: "任务未通过", id: "Misi belum diterima" }), body: reason || pick(lang, { en: "Please send a clearer screenshot.", zh: "请发送更清晰的截图。", id: "Kirim tangkapan layar yang lebih jelas." }) }
    ), approve ? "/spin?tab=prizes" : "/quests");
    res.json({ ok: true });
  }));

  app.get("/api/reborn/admin/quests", deps.requireAdmin(async (_req, res) => { res.json(await questConfig()); }));

  app.put("/api/reborn/admin/quests", deps.requireAdmin(async (req, res) => {
    const config = cleanQuestConfig(req.body, await questConfig());
    const value = JSON.stringify(config);
    await db.insert(appSettings).values({ key: SETTINGS_KEY, value, updatedAt: new Date() })
      .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
    res.json(config);
  }));
}
