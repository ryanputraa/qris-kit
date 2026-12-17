<script setup lang="ts">
import { ref, watch } from "vue";
import { parseRupiah, toDynamic } from "../../lib/index.js";
import { amountErrorText } from "../i18n";
import { splitLine, type Item } from "../items";
import { rupiah, toSvg } from "../qr";

/** Inline handlers such as onclick="..." are blocked by the page's Content Security Policy. */
const print = (): void => window.print();

const props = defineProps<{ payload: string; merchant: string }>();

interface Card {
  name: string;
  amount: string;
  svg: string;
}

const STORAGE_KEY = "qris-kit:items";
const COLUMNS_KEY = "qris-kit:columns";
const items = ref<Item[]>(load());
const columns = ref<number>(Number(localStorage.getItem(COLUMNS_KEY)) || 3);
const bulk = ref("");
const cards = ref<Card[]>([]);
const problems = ref<string[]>([]);

function isItem(value: unknown): value is Item {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as Item).name === "string" &&
    typeof (value as Item).price === "string"
  );
}

function load(): Item[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (Array.isArray(saved)) return saved.filter(isItem);
  } catch {
    /* ignore broken storage */
  }
  return [
    { name: "Kopi susu", price: "18.000" },
    { name: "Es teh", price: "8.000" },
  ];
}

function addItem(): void {
  items.value.push({ name: "", price: "" });
}

function importBulk(): void {
  const parsed = bulk.value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map(splitLine);
  items.value = [...items.value.filter((i) => i.name || i.price), ...parsed];
  bulk.value = "";
}

function clearAll(): void {
  if (window.confirm("Hapus semua produk dari daftar?")) items.value = [];
}

let renderId = 0;
watch(
  [items, () => props.payload],
  async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.value));
    const id = ++renderId;
    const next: Card[] = [];
    const errs: string[] = [];
    for (const item of items.value) {
      if (!item.name.trim() && !item.price.trim()) continue;
      const label = item.name.trim() || "(tanpa nama)";
      if (!item.price.trim()) {
        errs.push(`${label}: harga belum diisi.`);
        continue;
      }
      try {
        const amount = parseRupiah(item.price);
        next.push({ name: item.name.trim(), amount, svg: await toSvg(toDynamic(props.payload, { amount })) });
      } catch (err) {
        errs.push(`${label}: ${amountErrorText((err as Error).message, "harga")}`);
      }
    }
    if (id !== renderId) return;
    cards.value = next;
    problems.value = errs;
  },
  { deep: true, immediate: true },
);

watch(columns, (n) => localStorage.setItem(COLUMNS_KEY, String(n)));
</script>

<template>
  <div class="sheet">
    <div class="no-print">
      <ol class="items">
        <li v-for="(item, i) in items" :key="i">
          <input v-model="item.name" placeholder="Nama produk" aria-label="Nama produk" />
          <input v-model="item.price" class="price-input" inputmode="decimal" placeholder="Harga" aria-label="Harga" />
          <button type="button" class="icon" :aria-label="`Hapus ${item.name || 'produk'}`" @click="items.splice(i, 1)">
            ×
          </button>
        </li>
      </ol>
      <p v-if="!items.length" class="placeholder">Belum ada produk. Tambahkan satu per satu atau tempel daftar.</p>
      <div class="row">
        <button type="button" @click="addItem">+ Tambah produk</button>
        <button v-if="items.length" type="button" class="link muted" @click="clearAll">Hapus semua</button>
      </div>
      <details class="more">
        <summary>Tempel banyak sekaligus</summary>
        <p class="hint">Satu produk per baris, nama lalu harga. Bisa disalin langsung dari Excel atau Google Sheets.</p>
        <textarea v-model="bulk" rows="4" placeholder="Nasi goreng, 25.000&#10;Teh manis; 5.000&#10;Kerupuk	2rb" />
        <button type="button" :disabled="!bulk.trim()" @click="importBulk">Tambahkan ke daftar</button>
      </details>
      <ul v-if="problems.length" class="issues">
        <li v-for="p in problems" :key="p" class="error">
          <span>{{ p }}</span>
        </li>
      </ul>
      <div class="print-bar">
        <label>
          <span>Label per baris</span>
          <select v-model.number="columns">
            <option :value="2">2 (besar)</option>
            <option :value="3">3</option>
            <option :value="4">4 (kecil)</option>
          </select>
        </label>
        <button type="button" class="primary" :disabled="!cards.length" @click="print">
          Cetak {{ cards.length }} label
        </button>
      </div>
      <p class="hint">Cetak di kertas A4. Setelah dicetak, uji satu label dengan nominal kecil.</p>
    </div>

    <div class="grid" :style="{ '--cols': columns }">
      <figure v-for="(card, i) in cards" :key="i" class="ticket small">
        <figcaption class="product">{{ card.name }}</figcaption>
        <div class="qr" v-html="card.svg" />
        <div class="price">{{ rupiah(card.amount) }}</div>
        <div class="scan">{{ merchant }}</div>
      </figure>
    </div>
  </div>
</template>
