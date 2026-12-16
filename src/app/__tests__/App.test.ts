// @vitest-environment happy-dom
import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import App from "../App.vue";

async function settle() {
  for (let i = 0; i < 5; i++) await flushPromises();
}

describe("App", () => {
  it("walks from a pasted QRIS to a QR with an amount", async () => {
    const wrapper = mount(App);
    expect(wrapper.text()).not.toContain("Hasil pemeriksaan");

    await wrapper.find("button.link").trigger("click");
    await settle();
    expect(wrapper.text()).toContain("TOKO KOPI CONTOH");
    expect(wrapper.text()).toContain("Usaha Mikro");
    expect(wrapper.text()).toContain("Tidak ada masalah ditemukan");

    await wrapper.find("input[placeholder='Rp 25.000']").setValue("Rp 25.000");
    await settle();
    expect(wrapper.find(".ticket .qr svg").exists()).toBe(true);
    expect(wrapper.find(".ticket .price").text().replace(/\s/g, " ")).toMatch(/Rp\s?25\.000/);
  });

  it("explains a broken payload instead of offering a QR", async () => {
    const wrapper = mount(App);
    await wrapper.find("textarea").setValue("000201010211");
    await settle();
    expect(wrapper.text()).toContain("Missing tag 52");
    expect(wrapper.find(".tabs").exists()).toBe(false);
  });

  it("builds a printable sheet with one QR per product", async () => {
    localStorage.clear();
    const wrapper = mount(App);
    await wrapper.find("button.link").trigger("click");
    await settle();
    await wrapper.findAll(".tabs button")[1]?.trigger("click");
    await settle();
    const tickets = wrapper.findAll(".grid .ticket");
    expect(tickets).toHaveLength(2);
    expect(tickets[0]?.text()).toContain("Kopi susu");

    await wrapper.find("details textarea").setValue("Nasi goreng, 25.000\nTeh manis; 5.000");
    await wrapper.findAll("details button")[0]?.trigger("click");
    await settle();
    expect(wrapper.findAll(".grid .ticket")).toHaveLength(4);
    expect(JSON.parse(localStorage.getItem("qris-kit:items") ?? "[]")).toHaveLength(4);
  });
});

