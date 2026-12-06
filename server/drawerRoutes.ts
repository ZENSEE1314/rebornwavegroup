// POS cash drawer count: starting cash when the POS is started, a count at closing that must tally (or say why not),
// and the last closing shown the next day. Rules in shared/drawerCount.ts.
import type { Express, Request, Response } from "express";
import { and, desc, eq, gte, isNull, isNotNull, lt, lte } from "drizzle-orm";
import { cashDrawerSessions, posTickets } from "@shared/schema";
import { cashEffectOf, drawerAmount, drawerDifference, expectedCash } from "@shared/drawerCount";
import { db } from "./db";
import { getUserId } from "./multiAuth";
import { tr } from "./i18n";

const HISTORY_SIZE = 14;
const NOTE_MAX = 300;

type Handler = (req: Request, res: Response) => Promise<any>;
interface DrawerDeps {
  requireStaff: (handler: Handler) => Handler;
  companyIdOf: (req: Request) => Promise<number>;
  venueDay: () => Promise<string>;
  userNameOf: (companyId: number, userId: string) => Promise<string>;
  log: (req: Request, targetId: number, action: string, description: string) => Promise<void>;
}
type Session = typeof cashDrawerSessions.$inferSelect;

const noteOf = (value: unknown) => String(value || "").trim().slice(0, NOTE_MAX) || null;

// Cash that moved through the drawer since the starting count: bills paid since then, less refunds of bills paid before it.
async function cashSince(companyId: number, from: Date, to: Date) {
  const mine = eq(posTickets.companyId, companyId);
  const paid = await db.select().from(posTickets).where(and(mine, eq(posTickets.status, "paid"), gte(posTickets.paidAt, from), lte(posTickets.paidAt, to)));
  const refunded = await db.select().from(posTickets).where(and(mine, eq(posTickets.status, "refunded"), lt(posTickets.paidAt, from), gte(posTickets.refundedAt, from), lte(posTickets.refundedAt, to)));
  const sum = (tickets: typeof paid) => tickets.reduce((total, ticket) => total + cashEffectOf(ticket), 0);
  return { cashSales: sum(paid), cashRefunds: sum(refunded) };
}

async function openSession(companyId: number): Promise<Session | undefined> {
  const [row] = await db.select().from(cashDrawerSessions).where(and(eq(cashDrawerSessions.companyId, companyId), isNull(cashDrawerSessions.closedAt))).limit(1);
  return row;
}

const closedSessions = (companyId: number, limit: number) => db.select().from(cashDrawerSessions)
  .where(and(eq(cashDrawerSessions.companyId, companyId), isNotNull(cashDrawerSessions.closedAt))).orderBy(desc(cashDrawerSessions.closedAt)).limit(limit);

export function registerDrawerRoutes(app: Express, deps: DrawerDeps) {
  app.get("/api/reborn/pos/drawer", deps.requireStaff(async (req, res) => {
    const companyId = await deps.companyIdOf(req);
    const [open, history] = await Promise.all([openSession(companyId), closedSessions(companyId, HISTORY_SIZE)]);
    const flow = open ? await cashSince(companyId, open.openedAt, new Date()) : null;
    const live = open && flow ? { ...open, ...flow, expected: expectedCash({ opening: Number(open.openingAmount), ...flow, cashAdded: 0, cashTakenOut: 0 }) } : null;
    res.json({ today: await deps.venueDay(), open: live, last: history[0] ?? null, history });
  }));

  app.post("/api/reborn/pos/drawer/open", deps.requireStaff(async (req, res) => {
    const amount = drawerAmount(req.body?.amount);
    if (amount === null) return res.status(400).json({ message: tr(req, { en: "Count the drawer and type the starting cash (0 if it is empty).", zh: "请清点钱箱并输入开店现金（空的请填 0）。", id: "Hitung laci lalu isi uang awal (0 jika kosong)." }) });
    const companyId = await deps.companyIdOf(req);
    const alreadyOpen = () => res.status(409).json({ message: tr(req, { en: "The drawer is already started. Close it first.", zh: "钱箱已开始记录，请先结算。", id: "Laci sudah dimulai. Tutup dulu." }) });
    if (await openSession(companyId)) return alreadyOpen();
    const userId = getUserId(req)!;
    const [last] = await closedSessions(companyId, 1);
    // The unique index (one open drawer per company) answers two tills starting at the same moment.
    const [row] = await db.insert(cashDrawerSessions).values({
      companyId, day: await deps.venueDay(), openingAmount: String(amount), openingNote: noteOf(req.body?.note),
      previousCounted: last?.counted ?? null, openedBy: userId, openedByName: await deps.userNameOf(companyId, userId), openedAt: new Date(),
    }).onConflictDoNothing().returning();
    if (!row) return alreadyOpen();
    await deps.log(req, row.id, "drawer_open", `Started the cash drawer with RP ${amount.toLocaleString()}${last?.counted != null ? ` (last closing RP ${Number(last.counted).toLocaleString()})` : ""}`);
    res.json({ session: row });
  }));

  app.post("/api/reborn/pos/drawer/close", deps.requireStaff(async (req, res) => {
    const counted = drawerAmount(req.body?.counted);
    if (counted === null) return res.status(400).json({ message: tr(req, { en: "Count the drawer and type the cash in it.", zh: "请清点钱箱并输入现金金额。", id: "Hitung laci lalu isi jumlah uangnya." }) });
    const cashAdded = drawerAmount(req.body?.added) ?? 0;
    const cashTakenOut = drawerAmount(req.body?.takenOut) ?? 0;
    const note = noteOf(req.body?.note);
    const companyId = await deps.companyIdOf(req);
    const open = await openSession(companyId);
    const notOpen = () => res.status(409).json({ message: tr(req, { en: "This drawer is already closed.", zh: "该钱箱已结算。", id: "Laci ini sudah ditutup." }) });
    if (!open || open.id !== Number(req.body?.id)) return notOpen();
    const closedAt = new Date();
    const flow = await cashSince(companyId, open.openedAt, closedAt);
    const expected = expectedCash({ opening: Number(open.openingAmount), ...flow, cashAdded, cashTakenOut });
    // A bill paid while the cashier was counting changes what should be there: show the new figure before saving.
    if (req.body?.salesSeen !== undefined && Number(req.body.salesSeen) !== flow.cashSales - flow.cashRefunds) {
      return res.status(409).json({ message: tr(req, { en: "A cash bill changed while you were counting. Check the new total and save again.", zh: "清点时有现金账单变动，请核对新金额后再保存。", id: "Ada tagihan tunai yang berubah saat menghitung. Periksa total baru lalu simpan lagi." }) });
    }
    const difference = drawerDifference(counted, expected);
    if (difference !== 0 && !note) return res.status(400).json({ message: tr(req, { en: "The cash does not tally. Count again, or write the reason in the note.", zh: "现金不符。请重新清点，或在备注中写明原因。", id: "Uang tidak cocok. Hitung lagi, atau tulis alasannya di catatan." }) });
    const userId = getUserId(req)!;
    const [row] = await db.update(cashDrawerSessions).set({
      closedAt, closedBy: userId, closedByName: await deps.userNameOf(companyId, userId), cashSales: String(flow.cashSales), cashRefunds: String(flow.cashRefunds),
      cashAdded: String(cashAdded), cashTakenOut: String(cashTakenOut), expected: String(expected), counted: String(counted), difference: String(difference), closingNote: note,
    }).where(and(eq(cashDrawerSessions.id, open.id), isNull(cashDrawerSessions.closedAt))).returning();
    if (!row) return notOpen();
    await deps.log(req, row.id, "drawer_close", `Counted the cash drawer: RP ${counted.toLocaleString()}, expected RP ${expected.toLocaleString()}, ${difference === 0 ? "tallies" : `difference RP ${difference.toLocaleString()} (${note})`}`);
    res.json({ session: row });
  }));
}
