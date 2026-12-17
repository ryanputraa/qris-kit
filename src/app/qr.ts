import jsQR from "jsqr";
import QRCode from "qrcode";

const QR_OPTIONS = { errorCorrectionLevel: "M", margin: 2 } as const;

/** Render a payload as an SVG string (black on white, whatever the page theme). */
export function toSvg(payload: string): Promise<string> {
  return QRCode.toString(payload, { ...QR_OPTIONS, type: "svg", color: { dark: "#000000", light: "#ffffff" } });
}

async function loadImage(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") return createImageBitmap(file);
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Read a QR code from a photo or screenshot, entirely in the browser. Tries a few
 * sizes: a large QR is found faster and more reliably when scaled down, a small QR in
 * a big photo needs more pixels.
 */
export async function readQrFromFile(file: Blob): Promise<string | null> {
  const image = await loadImage(file);
  const longest = Math.max(image.width, image.height);
  const sizes = [1000, 1800, 600].filter((s, i) => i === 0 || s < longest);
  for (const size of sizes) {
    const scale = Math.min(1, size / longest);
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    // Transparent screenshots would otherwise read as black.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    const { data } = ctx.getImageData(0, 0, width, height);
    const result = jsQR(data, width, height, { inversionAttempts: "attemptBoth" });
    if (result?.data) return result.data;
  }
  return null;
}

/**
 * Show control, invisible and bidi characters as `[U+202E]`, so a crafted value cannot
 * display as something other than what it holds.
 */
export function visible(text: string): string {
  return text.replace(
    /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu,
    (c) => `[U+${(c.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}]`,
  );
}

/** "Rp 25.000" for a plain amount (digits, up to 2 decimals); anything else as written. */
export function shownAmount(amount: string): string {
  return /^\d+(?:\.\d{1,2})?$/.test(amount) ? rupiah(amount) : visible(amount);
}

/** "Rp 25.000" in Indonesian notation. */
export function rupiah(amount: string | number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number(amount));
}

/** A file name safe on every OS, e.g. "qris-toko-kopi-25000.png". */
export function fileName(...parts: string[]): string {
  const slug = parts
    .join("-")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug || "qris"}.png`;
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, size: number, weight: number): void {
  let px = size;
  do {
    ctx.font = `${weight} ${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    px -= 2;
  } while (ctx.measureText(text).width > maxWidth && px > 12);
}

/**
 * A shareable PNG: the merchant name, the QR and the price, sized for a phone screen
 * or a chat message.
 */
export async function ticketPng(payload: string, title: string, price: string): Promise<Blob> {
  const width = 720;
  const qrSize = 600;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = 920;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Browser ini tidak bisa membuat gambar.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, canvas.height);
  ctx.fillStyle = "#111827";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  fitFont(ctx, title, width - 80, 40, 600);
  ctx.fillText(title, width / 2, 70);
  const qr = document.createElement("canvas");
  await QRCode.toCanvas(qr, payload, { ...QR_OPTIONS, width: qrSize });
  ctx.drawImage(qr, (width - qrSize) / 2, 115, qrSize, qrSize);
  fitFont(ctx, price, width - 80, 64, 800);
  ctx.fillText(price, width / 2, 780);
  const hint = "Scan dengan aplikasi bank atau e-wallet";
  ctx.fillStyle = "#4b5563";
  fitFont(ctx, hint, width - 80, 26, 400);
  ctx.fillText(hint, width / 2, 855);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Gambar gagal dibuat."))), "image/png");
  });
}

/** Save a blob as a file through a temporary link. */
export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Whether the browser can hand a PNG to the phone's share sheet. */
export function canShareFiles(): boolean {
  if (typeof navigator === "undefined" || typeof navigator.canShare !== "function") return false;
  try {
    return navigator.canShare({ files: [new File([""], "qris.png", { type: "image/png" })] });
  } catch {
    return false;
  }
}
