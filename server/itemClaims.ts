// Claim-later QR: an item with the "claim QR" tick prints one QR per unit sold on the paid bill; staff scan it once to hand the item over.
import { randomBytes } from "node:crypto";
import type { Express, Request, Response } from "express";
import { and, asc, eq, inArray, notInArray } from "drizzle-orm";
import { itemClaims, posProducts, posTicketItems, posTickets } from "@shared/schema";
import { db } from "./db";
import { getUserId } from "./multiAuth";
import { tr } from "./i18n";
import { currentTenant, homeCompanySlug } from "./tenantContext";

const CODE_BYTES = 9;
const OFF_BILL = ["rejected", "lost", "cancelled"];

type Handler = (req: Request, res: Response) => Promise<any>;
interface ClaimDeps {
  requireStaff: (handler: Handler) => Handler;
  publicBase: (req: Request) => string;
  companyIdOf: (req: Request) => Promise<number>;
  userNameOf: (companyId: number, userId: string) => Promise<string>;
}

// Makes the claim rows a paid bill is owed. A failure here is logged and never stops the sale: the QRs can be made later from "Claim QRs" on the bill.
export async function issueItemClaims(ticketId: number): Promise<void> {
  try { await makeClaims(ticketId); } catch (error) { console.error("[itemClaims] issue", error); }
}

// One row per unit of every claim-QR line. Safe to run twice (a line only gets what it is still missing).
async function makeClaims(ticketId: number): Promise<void> {
  const [ticket] = await db.select({ orderNo: posTickets.orderNo, companyId: posTickets.companyId }).from(posTickets).where(eq(posTickets.id, ticketId));
  if (!ticket?.companyId) return;
  const lines = await db.select({ id: posTicketItems.id, productId: posTicketItems.productId, name: posTicketItems.name, qty: posTicketItems.qty })
    .from(posTicketItems)
    .innerJoin(posProducts, eq(posProducts.id, posTicketItems.productId))
    .where(and(eq(posTicketItems.orderId, ticketId), eq(posProducts.claimQr, true), notInArray(posTicketItems.status, OFF_BILL)));
  if (!lines.length) return;
  const have = await db.select({ ticketItemId: itemClaims.ticketItemId }).from(itemClaims).where(eq(itemClaims.ticketId, ticketId));
  const haveCount = new Map<number, number>();
  for (const row of have) haveCount.set(row.ticketItemId, (haveCount.get(row.ticketItemId) || 0) + 1);
  const rows = lines.flatMap((line) => Array.from({ length: Math.max(0, line.qty - (haveCount.get(line.id) || 0)) }, () => ({
    companyId: ticket.companyId!, ticketId, ticketItemId: line.id, orderNo: ticket.orderNo, productId: line.productId, productName: line.name,
    code: randomBytes(CODE_BYTES).toString("base64url"),
  })));
  if (rows.length) await db.insert(itemClaims).values(rows);
}

// A refund withdraws the QRs nobody has used yet.
export async function voidItemClaims(ticketId: number): Promise<void> {
  await db.update(itemClaims).set({ status: "void" }).where(and(eq(itemClaims.ticketId, ticketId), eq(itemClaims.status, "open")));
}

export async function restoreItemClaims(ticketId: number): Promise<void> {
  await db.update(itemClaims).set({ status: "open" }).where(and(eq(itemClaims.ticketId, ticketId), eq(itemClaims.status, "void")));
}

// The code inside what was scanned: a link `/claim?c=CODE` or the bare code.
export function codeOfScan(scanned: unknown): string {
  const text = String(scanned || "").trim();
  const fromLink = text.match(/[?&]c=([^&#\s]+)/);
  return decodeURIComponent(fromLink ? fromLink[1] : text);
}

export function registerItemClaimRoutes(app: Express, deps: ClaimDeps) {
  const { requireStaff, publicBase, companyIdOf, userNameOf } = deps;
  const failed = (req: Request, res: Response, where: string, error: unknown) => {
    console.error(`[itemClaims] ${where}`, error);
    return res.status(500).json({ message: tr(req, { en: "Something went wrong. Please try again.", zh: "出错了，请重试。", id: "Terjadi kesalahan. Silakan coba lagi." }) });
  };
  const linkOf = (req: Request, code: string) => {
    const tenant = currentTenant()?.slug;
    const other = tenant && tenant !== homeCompanySlug() ? `&tenant=${encodeURIComponent(tenant)}` : "";
    return `${publicBase(req)}/claim?c=${encodeURIComponent(code)}${other}`;
  };
  const view = (claim: typeof itemClaims.$inferSelect) => ({
    id: claim.id, productName: claim.productName, orderNo: claim.orderNo, status: claim.status, claimedByName: claim.claimedByName, claimedAt: claim.claimedAt,
  });

  // The QRs of a paid bill, to print (again).
  app.get("/api/reborn/pos/orders/:id/claims", requireStaff(async (req, res) => {
    try {
      const companyId = await companyIdOf(req);
      const [ticket] = await db.select({ status: posTickets.status }).from(posTickets).where(and(eq(posTickets.id, Number(req.params.id)), eq(posTickets.companyId, companyId)));
      if (ticket?.status === "paid") await issueItemClaims(Number(req.params.id)); // a bill whose QRs could not be made at payment gets them now
      const claims = await db.select().from(itemClaims)
        .where(and(eq(itemClaims.companyId, companyId), eq(itemClaims.ticketId, Number(req.params.id)), inArray(itemClaims.status, ["open", "claimed"])))
        .orderBy(asc(itemClaims.id));
      res.json({ claims: claims.map((claim) => ({ ...view(claim), qr: linkOf(req, claim.code) })) });
    } catch (error) { failed(req, res, "list", error); }
  }));

  app.post("/api/reborn/pos/claims/lookup", requireStaff(async (req, res) => {
    try {
      const companyId = await companyIdOf(req);
      const [claim] = await db.select().from(itemClaims).where(and(eq(itemClaims.companyId, companyId), eq(itemClaims.code, codeOfScan(req.body?.code))));
      if (!claim) return res.status(404).json({ message: tr(req, { en: "This QR code is not valid.", zh: "此二维码无效。", id: "Kode QR ini tidak valid." }) });
      res.json({ claim: view(claim) });
    } catch (error) { failed(req, res, "lookup", error); }
  }));

  // One scan = one item handed over; the update only matches an open claim, so two scans at once never both succeed.
  app.post("/api/reborn/pos/claims/claim", requireStaff(async (req, res) => {
    try {
      const companyId = await companyIdOf(req);
      const userId = getUserId(req)!;
      const code = codeOfScan(req.body?.code);
      const [taken] = await db.update(itemClaims)
        .set({ status: "claimed", claimedBy: userId, claimedByName: await userNameOf(companyId, userId), claimedAt: new Date() })
        .where(and(eq(itemClaims.companyId, companyId), eq(itemClaims.code, code), eq(itemClaims.status, "open"))).returning();
      if (taken) return res.json({ claim: view(taken) });
      const [claim] = await db.select().from(itemClaims).where(and(eq(itemClaims.companyId, companyId), eq(itemClaims.code, code)));
      if (!claim) return res.status(404).json({ message: tr(req, { en: "This QR code is not valid.", zh: "此二维码无效。", id: "Kode QR ini tidak valid." }) });
      const message = claim.status === "void"
        ? tr(req, { en: "This QR code was cancelled (the bill was refunded).", zh: "此二维码已作废（账单已退款）。", id: "Kode QR ini dibatalkan (tagihan di-refund)." })
        : tr(req, { en: "This QR code was already used.", zh: "此二维码已被使用。", id: "Kode QR ini sudah dipakai." });
      res.status(400).json({ message, claim: view(claim) });
    } catch (error) { failed(req, res, "claim", error); }
  }));
}
