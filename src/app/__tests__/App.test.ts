// @vitest-environment happy-dom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import type { Issue, IssueCode } from "../../lib/index.js";
import { SAMPLE_STATIC } from "../../lib/fixtures.js";
import { toDynamic } from "../../lib/index.js";
import { encodeField, sampleWith } from "../../lib/test-helpers.js";
import App from "../App.vue";
import { amountErrorText, issueText } from "../i18n";
import { splitLine } from "../items";
import { fileName } from "../qr";

async function settle() {
  for (let i = 0; i < 5; i++) await flushPromises();
}

beforeEach(() => localStorage.clear());

describe("App", () => {
  it("shows an introduction until a QRIS is entered", () => {
    const wrapper = mount(App);
    expect(wrapper.text()).toContain("Untuk apa?");
    expect(wrapper.text()).not.toContain("Hasil pemeriksaan");
    expect(wrapper.text()).toContain("Tidak ada data yang dikirim ke server");
  });

  it("walks from the sample QRIS to a QR with an amount", async () => {
    const wrapper = mount(App);
    await wrapper.find("[data-test=sample]").trigger("click");
    await settle();
    expect(wrapper.text()).toContain("TOKO KOPI CONTOH");
    expect(wrapper.text()).toContain("Usaha Mikro");
    expect(wrapper.find(".status").text()).toContain("QRIS valid");
    expect(wrapper.text()).toContain("data karangan");
    expect(wrapper.find(".placeholder").exists()).toBe(true);

    await wrapper.find("[data-test=amount]").setValue("Rp 25.000");
    await settle();
    expect(wrapper.find(".ticket.big .qr svg").exists()).toBe(true);
    expect(wrapper.find(".ticket.big .price").text().replace(/\s/g, " ")).toMatch(/Rp\s?25\.000/);
    expect(wrapper.find(".payload code").text()).toContain("540525000");
  });

  it("explains a bad amount in Indonesian", async () => {
    const wrapper = mount(App);
    await wrapper.find("[data-test=sample]").trigger("click");
    await settle();
    await wrapper.find("[data-test=amount]").setValue("25,000");
    await settle();
    expect(wrapper.find('[role="alert"]').text()).toContain("titik untuk ribuan");
    expect(wrapper.find(".ticket.big").exists()).toBe(false);
  });

  it("ignores a fee field that holds only spaces", async () => {
    const wrapper = mount(App);
    await wrapper.find("[data-test=sample]").trigger("click");
    await settle();
    await wrapper.find("[data-test=amount]").setValue("25000");
    await wrapper.find("details.more select").setValue("fixed");
    await settle();
    await wrapper.find("details.more input[inputmode=decimal]").setValue("  ");
    await settle();
    expect(wrapper.find(".ticket.big .qr svg").exists()).toBe(true);
    expect(wrapper.find(".ticket.big .fee").exists()).toBe(false);

    await wrapper.find("details.more select").setValue("percent");
    await wrapper.find("details.more input[inputmode=decimal]").setValue("0.70");
    await settle();
    expect(wrapper.find(".ticket.big .fee").text()).toBe("+ biaya 0,7%");
    expect(wrapper.find(".payload code").text()).toContain("57030.7");
  });

  it("explains a broken payload instead of offering a QR", async () => {
    const wrapper = mount(App);
    await wrapper.find("textarea").setValue("000201010211");
    await settle();
    expect(wrapper.find(".status").text()).toContain("bermasalah");
    expect(wrapper.text()).toContain("Field 52 (kategori usaha (MCC)) tidak ada.");
    expect(wrapper.text()).toContain("Missing tag 52");
    expect(wrapper.find(".tabs").exists()).toBe(false);
  });

  // Regression: a bidi override in the name made it display reversed, and a fee or an
  // unusual amount was not shown as the payer would be charged.
  it("shows hidden characters, the fee and unusual amounts as they are", async () => {
    const mountWith = async (payload: string) => {
      localStorage.setItem("qris-kit:payload", payload);
      const wrapper = mount(App);
      await settle();
      return wrapper;
    };
    const crafted = await mountWith(
      sampleWith((b) => b.replace("5916TOKO KOPI CONTOH", encodeField("59", "TOKO A\u202Eoknab"))),
    );
    expect(crafted.find(".facts .name").text()).toBe("TOKO A[U+202E]oknab");
    expect(crafted.html()).not.toContain("\u202E");
    expect(crafted.find(".status").text()).toContain("bermasalah");
    expect(crafted.text()).toContain("karakter tersembunyi");

    const withFee = await mountWith(toDynamic(SAMPLE_STATIC, { amount: 25000, fee: { type: "fixed", value: "5000" } }));
    expect(withFee.find("[data-test=fee]").text().replace(/\s/g, " ")).toMatch(/\+ Rp\s?5\.000/);
    expect(withFee.text()).toContain("biaya tambahan di atas nominal");

    const odd = await mountWith(
      sampleWith((b) => b.replace("010211", "010212").replace("5303360", `5303360${encodeField("54", "100.000")}`)),
    );
    expect(odd.find(".facts").text()).toContain("100.000");
    expect(odd.find(".facts").text()).not.toMatch(/Rp\s?100\b/);

    const alternate = await mountWith(
      sampleWith((b) => b + encodeField("64", encodeField("00", "ID") + encodeField("01", "TOKO LAIN"))),
    );
    expect(alternate.find(".facts").text()).toContain("TOKO LAIN");
  });

  it("lists every field in the technical details", async () => {
    const wrapper = mount(App);
    await wrapper.find("[data-test=sample]").trigger("click");
    await settle();
    const rows = wrapper.findAll(".fields tbody tr");
    expect(rows.length).toBe(20);
    expect(wrapper.find(".fields").text()).toContain("Merchant Criteria");
  });

  it("remembers the last QRIS on this device and forgets it on request", async () => {
    localStorage.setItem("qris-kit:payload", SAMPLE_STATIC);
    const wrapper = mount(App);
    expect(wrapper.text()).toContain("TOKO KOPI CONTOH");
    const clear = wrapper.findAll("button.link").find((b) => b.text() === "Hapus");
    await clear?.trigger("click");
    await settle();
    expect(localStorage.getItem("qris-kit:payload")).toBeNull();
    expect(wrapper.text()).toContain("Untuk apa?");
  });

  it("builds a printable sheet with one QR per product", async () => {
    const wrapper = mount(App);
    await wrapper.find("[data-test=sample]").trigger("click");
    await settle();
    await wrapper.findAll(".tabs button")[1]?.trigger("click");
    await settle();
    const tickets = wrapper.findAll(".grid .ticket");
    expect(tickets).toHaveLength(2);
    expect(tickets[0]?.text()).toContain("Kopi susu");

    await wrapper.find("details.more textarea").setValue("Nasi goreng, 25.000\nTeh manis; 5.000\nSalah, 25,000\nTanpa harga");
    await wrapper.find("details.more button").trigger("click");
    await settle();
    expect(wrapper.findAll(".grid .ticket")).toHaveLength(4);
    expect(wrapper.text()).toContain("Tanpa harga: harga belum diisi.");
    expect(wrapper.text()).toContain("Salah: Tulis 25.000");
    expect(JSON.parse(localStorage.getItem("qris-kit:items") ?? "[]")).toHaveLength(6);
  });
});

describe("issueText", () => {
  const all: IssueCode[] = [
    "malformed", "order", "missing", "duplicate", "empty", "format", "length", "template", "no-account",
    "not-qris", "nmid", "initiation", "currency", "country", "amount", "static-amount",
    "dynamic-no-amount", "fee", "crc", "crc-case", "characters", "cleaned",
    "multiple-qris", "alternate-name",
  ];

  it.each(all)("has Indonesian text for %s", (code) => {
    const issue: Issue = { level: "error", code, message: "x", tag: "59" };
    expect(issueText(issue)).toMatch(/\S/);
    expect(issueText(issue)).not.toBe("x");
  });

  it("names fields and sub-fields", () => {
    expect(issueText({ level: "error", code: "missing", message: "", tag: "64.00" })).toBe("Sub-field 64.00 tidak ada.");
    expect(issueText({ level: "error", code: "order", message: "", tag: "63" })).toContain("paling akhir");
    expect(issueText({ level: "warning", code: "amount", message: "", tag: "54" })).toContain("tidak lazim");
    expect(issueText({ level: "error", code: "empty", message: "", tag: "99" })).toBe("Field 99 kosong.");
    expect(issueText({ level: "error", code: "characters", message: "", tag: "59" })).toContain("tersembunyi");
    expect(issueText({ level: "warning", code: "characters", message: "", tag: "59" })).toContain("di luar ASCII");
  });

  it.each([
    ["is longer than 13 characters", "terlalu besar"],
    ["has more than 2 decimals", "2 angka"],
    ["Amount must be greater than zero.", "lebih dari nol"],
    ["must be more than 0 and less than 100", "kurang dari 100"],
    ["Cannot read", "tidak terbaca"],
  ])("amountErrorText(%s)", (message, expected) => {
    expect(amountErrorText(message)).toContain(expected);
  });
});

describe("splitLine", () => {
  it.each([
    ["Nasi goreng, 25.000", "Nasi goreng", "25.000"],
    ["Nasi goreng, 25.000,50", "Nasi goreng", "25.000,50"],
    ["Teh manis; 5.000", "Teh manis", "5.000"],
    ["Kerupuk\t2rb", "Kerupuk", "2rb"],
    ["Es teh - 8rb", "Es teh", "8rb"],
    ["Ayam bakar Rp 32.000,-", "Ayam bakar", "Rp 32.000,-"],
    ["Kopi 2 gelas 20000", "Kopi 2 gelas", "20000"],
    ["7up", "7up", ""],
    ["Tanpa harga", "Tanpa harga", ""],
  ])("%j", (line, name, price) => {
    expect(splitLine(line)).toEqual({ name, price });
  });
  // Regression: a long pasted line without a separator took seconds (quadratic regex).
  it("handles a very long line quickly", () => {
    const line = `${"1".repeat(100_000)}x`;
    const start = Date.now();
    expect(splitLine(line)).toEqual({ name: line, price: "" });
    expect(Date.now() - start).toBeLessThan(1000);
    expect(splitLine(`${"N".repeat(150)} 25.000`)).toEqual({ name: "N".repeat(150), price: "25.000" });
  });
});

describe("fileName", () => {
  it.each([
    [["qris", "TOKO KOPI CONTOH", "25000"], "qris-toko-kopi-contoh-25000.png"],
    [["qris", "KOPI SÉDAP", "25000.5"], "qris-kopi-sedap-25000-5.png"],
    [["qris", "Café Ñandú"], "qris-cafe-nandu.png"],
    [["咖啡店"], "qris.png"],
  ])("%j", (parts, name) => {
    expect(fileName(...parts)).toBe(name);
  });
});
