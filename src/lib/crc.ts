const encoder = new TextEncoder();

/**
 * CRC-16/CCITT-FALSE (polynomial 0x1021, initial value 0xFFFF, no reflection, no final
 * XOR): the checksum EMVCo merchant-presented QR codes, and therefore QRIS, carry in
 * tag 63. It is computed over the UTF-8 bytes of the payload up to and including the
 * `6304` header of the CRC field.
 *
 * @returns four upper-case hex digits, e.g. `"29B1"` for `"123456789"`
 */
export function crc16(input: string): string {
  let crc = 0xffff;
  for (const byte of encoder.encode(input)) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}
