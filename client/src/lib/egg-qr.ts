import { apiRequest } from "@/lib/queryClient";
import { printQrSlip } from "@/lib/receipt";
import { qrSvgNow } from "@/lib/qr-download";
import { translate as tr } from "@/lib/i18n";

export type EggQrOutcome = "printed" | "none" | "used" | "skipped" | "failed";

// Prints the slip with the egg QR of a paid bill. `auto` is the print that follows a payment: the server only answers it when the admin
// switched "print automatically" on. A used or empty QR prints nothing.
export async function printEggQr(orderId: number, orderNo: string, opts: { auto?: boolean } = {}): Promise<EggQrOutcome> {
  try {
    const res = await apiRequest("POST", `/api/reborn/pos/orders/${orderId}/egg-qr${opts.auto ? "?auto=1" : ""}`);
    const data = await res.json();
    if (data.skipped) return "skipped";
    if (!data.eligible) return "none";
    if (data.status === "claimed") return "used";
    printQrSlip(tr("pza.print.title"), tr("pza.print.sub", { n: orderNo }), [{ svg: qrSvgNow(data.qr), label: tr("pza.print.label") }]);
    return "printed";
  } catch {
    return "failed";
  }
}

// A test egg of one kind: prints its QR. Scanning it gives an egg that hatches in 2 minutes and gives no prize.
export async function printTestEgg(tier: string): Promise<boolean> {
  try {
    const res = await apiRequest("POST", "/api/reborn/pos/egg-test", { tier });
    const data = await res.json();
    printQrSlip(tr("pza.test.slip"), tr(`pz.tier.${tier}`), [{ svg: qrSvgNow(data.qr), label: tr("pza.test.label") }]);
    return true;
  } catch {
    return false;
  }
}
