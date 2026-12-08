// A table's QR as a square (1:1) PNG with the table number under it. Served as a real file because the phone app can only download from an address.
import QRCode from "qrcode";

const SIZE = 1000;
const QR_SIZE = 820;
const QR_TOP = 40;
const LABEL_BASELINE = 950;

const escapeXml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function tableQrPng(link: string, label: string): Promise<Buffer> {
  const sharp = (await import("sharp")).default;
  const qr = await QRCode.toBuffer(link, { width: QR_SIZE, margin: 1, errorCorrectionLevel: "M" });
  const caption = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}"><text x="${SIZE / 2}" y="${LABEL_BASELINE}" font-family="sans-serif" font-size="80" font-weight="bold" text-anchor="middle">${escapeXml(label)}</text></svg>`);
  return sharp({ create: { width: SIZE, height: SIZE, channels: 3, background: "#ffffff" } })
    .composite([{ input: qr, top: QR_TOP, left: (SIZE - QR_SIZE) / 2 }, { input: caption, top: 0, left: 0 }])
    .png()
    .toBuffer();
}
