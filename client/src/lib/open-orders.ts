// Orders made from a table QR with no account: the phone keeps one signed token per order, so after sign-up or log-in the orders (and their points) can be moved to the account.
const KEY = "rw_open_orders";
const KEEP_MAX = 20;
export interface OpenOrderKeep { orderNo: string; token: string }

export function readOpenOrders(): OpenOrderKeep[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(saved) ? saved.filter((x) => x && typeof x.orderNo === "string" && typeof x.token === "string") : [];
  } catch { return []; }
}
export function rememberOpenOrder(keep: OpenOrderKeep) {
  try {
    const rest = readOpenOrders().filter((x) => x.orderNo !== keep.orderNo);
    localStorage.setItem(KEY, JSON.stringify([...rest, keep].slice(-KEEP_MAX)));
  } catch { /* storage blocked: the orders just are not moved afterwards */ }
}
export function forgetOpenOrders() {
  try { localStorage.removeItem(KEY); } catch { /* nothing to forget */ }
}
