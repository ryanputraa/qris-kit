import { encodeField } from "./tlv.js";
import { withCrc } from "./qris.js";
import { parseTlv } from "./tlv.js";

/**
 * A synthetic static QRIS for a made-up merchant. Not a real account: the NMID and PAN
 * are placeholders, so a payment app would reject it. Used by tests and the demo page.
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

export const SAMPLE_STATIC = withCrc(parseTlv(sampleStaticBody()));
