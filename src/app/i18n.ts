import type { Issue } from "../lib/index.js";

const FIELD_NAMES: Readonly<Record<string, string>> = {
  "00": "format payload",
  "01": "metode inisiasi",
  "52": "kategori usaha (MCC)",
  "53": "mata uang",
  "54": "nominal",
  "55": "indikator tip/biaya",
  "56": "biaya tetap",
  "57": "biaya persen",
  "58": "kode negara",
  "59": "nama merchant",
  "60": "kota merchant",
  "61": "kode pos",
  "62": "data tambahan",
  "63": "CRC",
  "64": "nama dalam bahasa lain",
};

function field(tag: string | undefined): string {
  if (!tag) return "field";
  const name = FIELD_NAMES[tag];
  return name ? `field ${tag} (${name})` : `field ${tag}`;
}

/** Indonesian wording for a validation issue. The English original stays available as detail. */
export function issueText(issue: Issue): string {
  const f = field(issue.tag);
  switch (issue.code) {
    case "malformed":
      return "Teks ini bukan kode QRIS yang utuh. Pastikan seluruh isi QR tersalin, tanpa terpotong.";
    case "order":
      return issue.tag === "63" ? "CRC (field 63) harus berada paling akhir." : "Field 00 harus berada paling depan.";
    case "missing":
      return issue.tag?.includes(".") ? `Sub-field ${issue.tag} tidak ada.` : `${capital(f)} tidak ada.`;
    case "duplicate":
      return `${capital(f)} muncul lebih dari sekali.`;
    case "empty":
      return `${capital(f)} kosong.`;
    case "format":
      return `Format ${f} tidak sesuai standar.`;
    case "length":
      return `${capital(f)} lebih panjang dari batas standar.`;
    case "template":
      return `Isi ${f} rusak: seharusnya berisi sub-field.`;
    case "no-account":
      return "Tidak ada data akun merchant di kode ini.";
    case "not-qris":
      return "Tidak ada data QRIS nasional (ID.CO.QRIS.WWW). Mungkin ini kode pembayaran lain, bukan QRIS.";
    case "nmid":
      return "NMID (nomor merchant nasional) tidak ditemukan.";
    case "initiation":
      return "Field 01 harus 11 (statis) atau 12 (dinamis).";
    case "currency":
      return "Mata uang bukan Rupiah (kode 360).";
    case "country":
      return "Kode negara bukan ID (Indonesia).";
    case "amount":
      return issue.level === "error"
        ? `Nominal di ${f} tidak valid.`
        : `Penulisan nominal di ${f} tidak lazim; beberapa aplikasi bisa salah membaca.`;
    case "static-amount":
      return "QR statis (01=11) tetapi berisi nominal. Aplikasi pembayar biasanya mengharapkan 01=12.";
    case "dynamic-no-amount":
      return "QR dinamis (01=12) tetapi tidak berisi nominal.";
    case "fee":
      return issue.level === "error"
        ? "Data tip/biaya tambahan (field 55 sampai 57) tidak konsisten."
        : "Pembeli membayar tip atau biaya tambahan di atas nominal (field 55 sampai 57).";
    case "crc":
      return "Checksum (CRC) tidak cocok: kode ini berubah atau salah ketik. Jangan dicetak.";
    case "crc-case":
      return "CRC ditulis dengan huruf kecil; standar memakai huruf besar.";
    case "characters":
      return issue.level === "error"
        ? `${capital(f)} berisi karakter tersembunyi atau karakter kontrol. Teks yang tampil bisa berbeda dari isinya. Jangan dipakai.`
        : `${capital(f)} berisi huruf atau tanda di luar ASCII biasa (misalnya huruf mirip dari abjad lain). Aplikasi pembayaran bisa membacanya berbeda.`;
    case "multiple-qris":
      return "Ada lebih dari satu data QRIS nasional (ID.CO.QRIS.WWW). Aplikasi pembayaran bisa memakai NMID yang berbeda dari yang tampil di sini. Jangan dipakai.";
    case "alternate-name":
      return "Ada nama merchant kedua (field 64). Sebagian aplikasi pembayaran menampilkan nama itu, bukan nama di field 59.";
    case "cleaned":
      return "Ada baris baru atau karakter tak terlihat di tengah kode, dan sudah dibuang sebelum dicek. Wajar untuk teks yang disalin dari chat; tidak wajar untuk kode dari gambar QR.";
  }
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Indonesian wording for an error thrown while reading an amount or fee. */
export function amountErrorText(message: string, what: "nominal" | "biaya" | "harga" = "nominal"): string {
  if (/ambiguous/.test(message)) return "Tulis 25.000 atau 25000: titik untuk ribuan, koma untuk desimal.";
  if (/13 characters/.test(message)) return `Angka ${what} terlalu besar.`;
  if (/2 decimals/.test(message)) return "Maksimal 2 angka di belakang koma.";
  if (/greater than zero|positive/.test(message)) return `${capital(what)} harus lebih dari nol.`;
  if (/less than 100/.test(message)) return "Persen biaya harus lebih dari 0 dan kurang dari 100.";
  return `${capital(what)} tidak terbaca. Contoh: 25000, Rp 25.000, atau 25rb.`;
}
