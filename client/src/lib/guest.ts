// A guest (table QR scanned, no account) keeps a signed token on the phone: after they sign up or log in, it proves the guest orders are theirs to move.
const KEY = "rw_guest";
export interface GuestKeep { id: string; token: string }

export function saveGuest(keep: GuestKeep) {
  try { localStorage.setItem(KEY, JSON.stringify(keep)); } catch { /* storage blocked: the orders just are not moved afterwards */ }
}
export function readGuest(): GuestKeep | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    return saved && typeof saved.id === "string" && typeof saved.token === "string" ? saved : null;
  } catch { return null; }
}
export function forgetGuest() {
  try { localStorage.removeItem(KEY); } catch { /* nothing to forget */ }
}
