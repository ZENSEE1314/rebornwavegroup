// Wi-Fi / LAN ESC/POS receipt printer on the venue network (HF-LPT230 at Reborn).
// The Windows POS app sends raster ESC/POS straight to this address on the raw-print port,
// so no Windows driver or print dialog is involved in counter auto-print.
export const NETWORK_PRINTER_PORT = 9100;
export const DEFAULT_NETWORK_PRINTER_IP = "192.168.1.108";
export const DEFAULT_NETWORK_PRINTER_WIDTH_MM = 72; // 80 mm paper

/** A private IPv4 address only: the printer is on the venue LAN, never a public host. */
export function cleanNetworkPrinterIp(value: unknown): string {
  const ip = String(value ?? "").trim();
  const parts = ip.split(".");
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return "";
  const [a, b] = parts.map(Number);
  const isPrivate = a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  return isPrivate ? parts.map((part) => String(Number(part))).join(".") : "";
}

export function networkPrinterLabel(value: unknown): string {
  const ip = cleanNetworkPrinterIp(value) || DEFAULT_NETWORK_PRINTER_IP;
  return `${ip}:${NETWORK_PRINTER_PORT}`;
}
