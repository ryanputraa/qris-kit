import { describe, expect, it } from "vitest";
import { SAMPLE_STATIC } from "./fixtures.js";
import { toDynamic } from "./qris.js";
import { explain, fieldName } from "./spec.js";
import { sampleWith } from "./test-helpers.js";
import { encodeField } from "./tlv.js";

describe("explain", () => {
  it("names every field and sub-field in payload order", () => {
    const fields = explain(toDynamic(SAMPLE_STATIC, { amount: 25000, fee: { type: "fixed", value: "500" } }));
    expect(fields.map((f) => `${f.path} ${f.name}`)).toEqual([
      "00 Payload Format Indicator",
      "01 Point of Initiation Method",
      "26 Merchant Account Information",
      "51 Merchant Account Information",
      "52 Merchant Category Code",
      "53 Transaction Currency",
      "54 Transaction Amount",
      "55 Tip or Convenience Indicator",
      "56 Convenience Fee (Fixed)",
      "58 Country Code",
      "59 Merchant Name",
      "60 Merchant City",
      "61 Postal Code",
      "62 Additional Data Field Template",
      "63 CRC",
    ]);
    const national = fields.find((f) => f.id === "51");
    expect(national?.children?.map((c) => [c.path, c.name, c.value, c.meaning])).toEqual([
      ["51.00", "Globally Unique Identifier", "ID.CO.QRIS.WWW", "national QRIS template; sub-tag 02 is the NMID"],
      ["51.02", "Merchant ID", "ID1029000000001", undefined],
      ["51.03", "Merchant Criteria", "UMI", "Usaha Mikro"],
    ]);
    expect(fields.find((f) => f.id === "01")?.meaning).toMatch(/^dynamic/);
    expect(fields.find((f) => f.id === "53")?.meaning).toBe("IDR, Indonesian rupiah");
    expect(fields.find((f) => f.id === "55")?.meaning).toBe("fixed convenience fee in tag 56");
    expect(fields.find((f) => f.id === "62")?.children?.[0]).toMatchObject({ path: "62.07", name: "Terminal Label", length: 7 });
  });

  it("gives no meaning for values that only match inherited object properties", () => {
    const national = (c: string) =>
      encodeField("51", encodeField("00", "ID.CO.QRIS.WWW") + encodeField("02", "ID1029000000001") + encodeField("03", c));
    const payload = sampleWith((b) =>
      b.replace(national("UMI"), national("toString")).replace("5303360", `5303360${encodeField("55", "constructor")}`),
    );
    const fields = explain(payload);
    expect(fields.find((f) => f.id === "55")?.value).toBe("constructor");
    expect(fields.find((f) => f.id === "55")).not.toHaveProperty("meaning");
    const criteria = fields.find((f) => f.id === "51")?.children?.find((c) => c.id === "03");
    expect(criteria?.value).toBe("toString");
    expect(criteria).not.toHaveProperty("meaning");
  });

  it.each(["constructor", "toString", "__proto__"])("fieldName(%j) is Unknown", (id) => {
    expect(fieldName(id)).toBe("Unknown");
  });

  it.each([
    ["00", undefined, "Payload Format Indicator"],
    ["02", undefined, "Merchant Account Information (card network)"],
    ["70", undefined, "Reserved for future use"],
    ["85", undefined, "Unreserved Template"],
    ["85", "62", "Payment system specific template"],
    ["20", "62", "Reserved for future use"],
    ["10", "62", "Merchant Tax ID"],
    ["01", "64", "Merchant Name - Alternate Language"],
    ["09", "64", "Reserved for future use"],
    ["07", "26", "Payment network specific"],
    ["00", "80", "Globally Unique Identifier"],
    ["05", "80", "Context specific data"],
  ])("fieldName(%s, %s) = %s", (id, parent, name) => {
    expect(fieldName(id, parent)).toBe(name);
  });
});
