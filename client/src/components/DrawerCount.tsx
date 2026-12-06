// Cash drawer count on the POS: starting cash (asked when the POS is started), the count at closing that is compared with
// what should be there, and the last closing shown the next day. Server: server/drawerRoutes.ts.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { drawerAmount, drawerDifference, expectedCash } from "@shared/drawerCount";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { localeTag, useTranslation } from "@/lib/i18n";
import { money } from "@/lib/money";

export const DRAWER_URL = "/api/reborn/pos/drawer";
const LATER_KEY = "rw.pos.drawer.later";
const FIELD = "mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-base text-white";
const PRIMARY = "rounded-xl bg-amber-400 py-3 text-sm font-bold text-black disabled:opacity-50";
const SECONDARY = "rounded-xl bg-white/10 py-3 text-sm font-bold";

export interface DrawerState { today: string; open: any | null; last: any | null; history: any[] }

export function useDrawer() {
  return useQuery<DrawerState>({ queryKey: [DRAWER_URL], queryFn: () => apiRequest("GET", DRAWER_URL).then((r) => r.json()) });
}

const when = (value: string) => new Date(value).toLocaleString(localeTag(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const laterDay = () => { try { return sessionStorage.getItem(LATER_KEY) || ""; } catch { return ""; } };
const keepLaterDay = (day: string) => { try { sessionStorage.setItem(LATER_KEY, day); } catch {} };

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className={`flex justify-between gap-3 ${strong ? "text-base font-black text-amber-300" : "text-white/70"}`}><span>{label}</span><span className="whitespace-nowrap">{value}</span></div>;
}

function Difference({ value }: { value: number }) {
  const { t } = useTranslation();
  if (value === 0) return <span className="font-bold text-emerald-300">✓ {t("pos.drawer.tally")}</span>;
  return <span className="font-bold text-red-300">{t(value < 0 ? "pos.drawer.short" : "pos.drawer.over", { amount: money(Math.abs(value)) })}</span>;
}

function Dialog({ title, children }: { title: string; children: React.ReactNode }) {
  return createPortal(
    <div className="fixed inset-0 z-[95] overflow-y-auto bg-black/85 p-4 text-white" role="dialog" aria-modal="true" aria-label={title}>
      <div className="mx-auto my-4 max-w-sm rounded-3xl border border-white/15 bg-[#160f2a] p-5">
        <h2 className="mb-3 text-xl font-black">{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function useDrawerSave(path: string, onSaved: (session: any) => void) {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => apiRequest("POST", `${DRAWER_URL}/${path}`, body).then((r) => r.json()),
    onSuccess: (data) => { void qc.invalidateQueries({ queryKey: [DRAWER_URL] }); onSaved(data.session); },
    onError: (e: any) => { void qc.invalidateQueries({ queryKey: [DRAWER_URL] }); toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }); },
  });
}

function StartDrawer({ last, onClose }: { last: any | null; onClose: () => void }) {
  const { t } = useTranslation();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const save = useDrawerSave("open", onClose);
  const typed = drawerAmount(amount);
  const moved = last && typed !== null ? drawerDifference(typed, Number(last.counted)) : 0;
  return (
    <Dialog title={t("pos.drawer.startTitle")}>
      <div className="mb-3 rounded-2xl border border-white/10 bg-black/30 p-3 text-sm">
        {last ? <><Row strong label={t("pos.drawer.lastCounted")} value={money(Number(last.counted))} /><p className="mt-1 text-xs text-white/50">{when(last.closedAt)} · {last.closedByName}</p></>
          : <p className="text-white/50">{t("pos.drawer.noLast")}</p>}
      </div>
      <label className="block text-sm font-semibold">{t("pos.drawer.startAmount")}
        <input type="number" inputMode="numeric" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} className={FIELD} />
      </label>
      {typed !== null && <p className="mt-1 text-sm text-white/60">{money(typed)}{moved !== 0 && <span className="ml-2 text-amber-200">{t(moved < 0 ? "pos.drawer.lessThanLast" : "pos.drawer.moreThanLast", { amount: money(Math.abs(moved)) })}</span>}</p>}
      <label className="mt-3 block text-sm">{t("pos.drawer.note")}
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className={FIELD} />
      </label>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" onClick={onClose} className={SECONDARY}>{t("pos.drawer.later")}</button>
        <button type="button" disabled={typed === null || save.isPending} onClick={() => save.mutate({ amount: typed, note })} className={PRIMARY}>{t("pos.drawer.startSave")}</button>
      </div>
    </Dialog>
  );
}

export function CloseDrawer({ session, onClose, onSaved }: { session: any; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const [counted, setCounted] = useState("");
  const [added, setAdded] = useState("");
  const [takenOut, setTakenOut] = useState("");
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState<any>(null);
  const save = useDrawerSave("close", setSaved);
  const flow = { opening: Number(session.openingAmount), cashSales: Number(session.cashSales), cashRefunds: Number(session.cashRefunds), cashAdded: drawerAmount(added) ?? 0, cashTakenOut: drawerAmount(takenOut) ?? 0 };
  const expected = expectedCash(flow);
  const typed = drawerAmount(counted);
  const difference = typed === null ? null : drawerDifference(typed, expected);
  if (saved) {
    return (
      <Dialog title={t("pos.drawer.savedTitle")}>
        <div className="space-y-1 text-sm"><Row label={t("pos.drawer.expected")} value={money(Number(saved.expected))} /><Row strong label={t("pos.drawer.counted")} value={money(Number(saved.counted))} /></div>
        <p className="mt-2 text-sm"><Difference value={Number(saved.difference)} /></p>
        <button type="button" onClick={onSaved} className={`mt-4 w-full ${PRIMARY}`}>{t("pos.done")}</button>
      </Dialog>
    );
  }
  return (
    <Dialog title={t("pos.drawer.closeTitle")}>
      <div className="space-y-1 rounded-2xl border border-white/10 bg-black/30 p-3 text-sm">
        <Row label={t("pos.drawer.opening")} value={money(flow.opening)} />
        <Row label={t("pos.drawer.cashSales")} value={`+ ${money(flow.cashSales)}`} />
        {flow.cashRefunds !== 0 && <Row label={t("pos.drawer.refunds")} value={`- ${money(flow.cashRefunds)}`} />}
        {flow.cashAdded > 0 && <Row label={t("pos.drawer.added")} value={`+ ${money(flow.cashAdded)}`} />}
        {flow.cashTakenOut > 0 && <Row label={t("pos.drawer.takenOut")} value={`- ${money(flow.cashTakenOut)}`} />}
        <Row strong label={t("pos.drawer.expected")} value={money(expected)} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <label className="block">{t("pos.drawer.added")}<input type="number" inputMode="numeric" min={0} value={added} onChange={(e) => setAdded(e.target.value)} placeholder="0" className={FIELD} /></label>
        <label className="block">{t("pos.drawer.takenOut")}<input type="number" inputMode="numeric" min={0} value={takenOut} onChange={(e) => setTakenOut(e.target.value)} placeholder="0" className={FIELD} /></label>
      </div>
      <label className="mt-3 block text-sm font-semibold">{t("pos.drawer.countNow")}
        <input type="number" inputMode="numeric" min={0} value={counted} onChange={(e) => setCounted(e.target.value)} className={FIELD} />
      </label>
      {difference !== null && <p className="mt-1 text-sm">{money(typed!)} · <Difference value={difference} /></p>}
      <label className="mt-3 block text-sm">{t(difference ? "pos.drawer.reason" : "pos.drawer.note")}
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className={FIELD} />
      </label>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" onClick={onClose} className={SECONDARY}>{t("pos.drawer.cancel")}</button>
        <button type="button" disabled={typed === null || save.isPending || (difference !== 0 && !note.trim())} className={PRIMARY}
          onClick={() => save.mutate({ id: session.id, counted: typed, added: flow.cashAdded, takenOut: flow.cashTakenOut, note, salesSeen: flow.cashSales - flow.cashRefunds })}>{t("pos.drawer.closeSave")}</button>
      </div>
    </Dialog>
  );
}

function History({ rows }: { rows: any[] }) {
  const { t } = useTranslation();
  return (
    <div className="mt-2 space-y-1.5">
      {rows.length === 0 && <p className="text-xs text-white/40">{t("pos.drawer.noHistory")}</p>}
      {rows.map((row) => (
        <div key={row.id} className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-xs text-white/70">
          <div className="flex justify-between gap-2"><b className="text-white">{when(row.closedAt)}</b><Difference value={Number(row.difference)} /></div>
          <p>{t("pos.drawer.opening")} {money(Number(row.openingAmount))} · {t("pos.drawer.cashSales")} {money(Number(row.cashSales) - Number(row.cashRefunds))} · {t("pos.drawer.counted")} {money(Number(row.counted))}</p>
          <p className="text-white/45">{row.openedByName} → {row.closedByName}{row.closingNote ? ` · ${row.closingNote}` : ""}</p>
        </div>
      ))}
    </div>
  );
}

export function DrawerCount() {
  const { t } = useTranslation();
  const { data } = useDrawer();
  const [dialog, setDialog] = useState<"" | "start" | "close">("");
  const [closing, setClosing] = useState<any>(null); // the figures being counted, kept while the dialog is open
  const [showHistory, setShowHistory] = useState(false);
  const open = data?.open ?? null;
  // Starting the POS: ask once for the starting cash, unless today's drawer was already counted or the person chose "later".
  useEffect(() => {
    if (!data?.today || data.open || data.last?.day === data.today || laterDay() === data.today) return;
    setDialog("start");
  }, [data?.today, data?.open?.id, data?.last?.day]);
  useEffect(() => { if (dialog === "close" && open) setClosing(open); }, [dialog, open]);
  if (!data) return null;
  const leaveStart = () => { keepLaterDay(data.today); setDialog(""); };
  const leaveClose = () => { setDialog(""); setClosing(null); };
  return (
    <div className="mb-4 max-w-2xl rounded-2xl border border-amber-400/25 bg-amber-500/5 p-3">
      <div className="sm:flex sm:items-center sm:justify-between sm:gap-4">
        <div className="mb-3 text-sm sm:mb-0">
          <p className="font-bold text-amber-100">💵 {t("pos.drawer.title")}</p>
          {open ? <>
            <p className="text-xs text-white/60">{t("pos.drawer.startedBy", { amount: money(Number(open.openingAmount)), name: open.openedByName, when: when(open.openedAt) })}</p>
            <p className="text-xs text-white/60">{t("pos.drawer.nowShould", { amount: money(Number(open.expected)) })}</p>
            {open.day !== data.today && <p className="text-xs font-bold text-red-300">{t("pos.drawer.oldOpen", { day: open.day })}</p>}
          </> : <p className="text-xs text-white/60">{data.last ? t("pos.drawer.lastLine", { amount: money(Number(data.last.counted)), when: when(data.last.closedAt) }) : t("pos.drawer.notStarted")}</p>}
        </div>
        <button type="button" onClick={() => setDialog(open ? "close" : "start")} className="w-full rounded-xl border border-amber-400/40 bg-amber-400/15 px-4 py-2.5 text-sm font-bold text-amber-100 sm:w-auto">{t(open ? "pos.drawer.closeButton" : "pos.drawer.startButton")}</button>
      </div>
      <button type="button" onClick={() => setShowHistory(!showHistory)} className="mt-2 text-xs font-semibold text-white/60 underline">{t("pos.drawer.history")}</button>
      {showHistory && <History rows={data.history} />}
      {dialog === "start" && !open && <StartDrawer last={data.last} onClose={leaveStart} />}
      {dialog === "close" && closing && <CloseDrawer session={open ?? closing} onClose={leaveClose} onSaved={leaveClose} />}
    </div>
  );
}
