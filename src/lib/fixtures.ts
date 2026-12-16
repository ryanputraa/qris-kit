import { encodeField } from "./tlv.js";
import { crc16 } from "./crc.js";

/**
 * The TLV body (without tag 63) of a synthetic static QRIS for a made-up merchant.
 * It is not a real account: the reverse domain, PAN and NMID are placeholders, so no
 * payment app can send money to it. Used by the tests, the README and the demo page.
 */
export function sampleStaticBody(): string {
  return (
    encodeField("00", "01") +
    encodeField("01", "11") +
    encodeField(
      "26",
      encodeField("00", "ID.CO.CONTOHBANK.WWW") +
        encodeField("01", "9360099900000000017") +
        encodeField("02", "000000000000017") +
        encodeField("03", "UMI"),
    ) +
    encodeField(
      "51",
      encodeField("00", "ID.CO.QRIS.WWW") +
        encodeField("02", "ID1029000000001") +
        encodeField("03", "UMI"),
    ) +
    encodeField("52", "5814") +
    encodeField("53", "360") +
    encodeField("58", "ID") +
    encodeField("59", "TOKO KOPI CONTOH") +
    encodeField("60", "JAKARTA PUSAT") +
    encodeField("61", "10110") +
    encodeField("62", encodeField("07", "KASIR01"))
  );
}

/** Append "6304" and the CRC to a TLV body. */
export function sealBody(body: string): string {
  return `${body}6304${crc16(`${body}6304`)}`;
}

/** The sample static QRIS, ready to use. */
export const SAMPLE_STATIC = sealBody(sampleStaticBody());
