/** A product on the price-tag sheet, as typed by the shop owner. */
export interface Item {
  name: string;
  price: string;
}

/** Longest line {@link splitLine} looks for a price at the end of without a separator. */
const MAX_SPLIT_LENGTH = 200;

/**
 * Split one pasted line into name and price. Accepts "Nasi goreng, 25.000",
 * "Teh manis; 5.000", "Es teh - 8rb", "Kerupuk 2000" and tab-separated rows copied
 * from a spreadsheet.
 */
export function splitLine(line: string): Item {
  for (const sep of ["\t", ";", "|"]) {
    const at = line.lastIndexOf(sep);
    if (at > 0) return { name: line.slice(0, at).trim(), price: line.slice(at + 1).trim() };
  }
  // The pattern below takes time proportional to the square of the line length; a
  // product line is short, so a long pasted line is kept whole instead of searched.
  if (line.length > MAX_SPLIT_LENGTH) return { name: line.trim(), price: "" };
  const match = /^(.*?)[\s,:=-]*((?:rp\.?\s*)?\d[\d.,]*\s*(?:rb|ribu|k|jt|juta)?(?:,-)?)$/i.exec(line);
  if (match?.[1]) return { name: match[1].trim(), price: (match[2] ?? "").trim() };
  return { name: line.trim(), price: "" };
}
