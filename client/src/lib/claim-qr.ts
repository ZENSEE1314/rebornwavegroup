import { apiRequest } from "@/lib/queryClient";
import { printQrSlip } from "@/lib/receipt";
import { qrSvgNow } from "@/lib/qr-download";
import { translate as tr } from "@/lib/i18n";

export type ClaimQrOutcome = "printed" | "none" | "failed";

interface ClaimQr { productName: string; status: string; qr: string }

// Prints the claim-later QR slip of a paid bill: one QR for each unit still to hand over. A bill with no such item prints nothing.
export async function printClaimQrs(orderId: number, orderNo: string): Promise<ClaimQrOutcome> {
  try {
    const res = await apiRequest("GET", `/api/reborn/pos/orders/${orderId}/claims`);
    const claims: ClaimQr[] = (await res.json()).claims.filter((claim: ClaimQr) => claim.status === "open");
    if (!claims.length) return "none";
    const parts = claims.map((claim, index) => ({ svg: qrSvgNow(claim.qr), label: `${index + 1}/${claims.length} · ${claim.productName}` }));
    printQrSlip(tr("pos.claim.slipTitle"), tr("pos.claim.slipSub", { n: orderNo }), parts);
    return "printed";
  } catch {
    return "failed";
  }
}
