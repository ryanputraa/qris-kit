<script setup lang="ts">
import { ref, watch } from "vue";
import { parseRupiah, toDynamic } from "../../lib/index.js";
import { rupiah, toSvg } from "../qr";

const props = defineProps<{ payload: string; merchant: string }>();

interface Item {
  name: string;
  price: string;
}
interface Card {
  name: string;
  amount: string;
  svg: string;
}

const STORAGE_KEY = "qris-kit:items";
const items = ref<Item[]>(load());
const bulk = ref("");
const cards = ref<Card[]>([]);
const problems = ref<string[]>([]);

function load(): Item[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    if (Array.isArray(saved) && saved.length) return saved;
  } catch {
    /* ignore broken storage */
  }
  return [
    { name: "Kopi susu", price: "18.000" },
    { name: "Es teh", price: "8.000" },
  ];
}

function printSheet() {
  window.print();
}

/** One item per line: "Nama, harga" or "Nama;harga" or "Nama<TAB>harga". */
function importBulk() {
  const parsed = bulk.value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const match = /^(.*?)[,;\t]\s*([^,;\t]+)$/.exec(line);
      return match ? { name: (match[1] ?? "").trim(), price: (match[2] ?? "").trim() } : { name: line, price: "" };
    });
  items.value = [...items.value.filter((i) => i.name || i.price), ...parsed];
  bulk.value = "";
}

watch(
  [items, () => props.payload],
  async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.value));
    const next: Card[] = [];
    const errs: string[] = [];
    for (const item of items.value) {
      if (!item.name && !item.price) continue;
      try {
        const amount = parseRupiah(item.price);
        next.push({ name: item.name, amount, svg: await toSvg(toDynamic(props.payload, { amount })) });
      } catch (err) {
        errs.push(`${item.name || "(tanpa nama)"}: ${(err as Error).message}`);
      }
    }
    cards.value = next;
    problems.value = errs;
  },
  { deep: true, immediate: true },
);
</script>

<template>
  <div class="sheet">
    <div class="no-print">
      <table class="items">
        <thead>
          <tr><th>Produk</th><th>Harga</th><th /></tr>
        </thead>
        <tbody>
          <tr v-for="(item, i) in items" :key="i">
            <td><input v-model="item.name" aria-label="Nama produk" /></td>
            <td><input v-model="item.price" inputmode="decimal" aria-label="Harga" /></td>
            <td><button type="button" class="link" @click="items.splice(i, 1)">Hapus</button></td>
          </tr>
        </tbody>
      </table>
      <button type="button" @click="items.push({ name: '', price: '' })">Tambah produk</button>
      <details>
        <summary>Tempel banyak sekaligus</summary>
        <textarea v-model="bulk" rows="4" placeholder="Nasi goreng, 25.000&#10;Teh manis, 5.000" />
        <button type="button" @click="importBulk">Tambahkan</button>
      </details>
      <ul v-if="problems.length" class="issues">
        <li v-for="p in problems" :key="p" class="error">{{ p }}</li>
      </ul>
      <button type="button" class="primary" :disabled="!cards.length" @click="printSheet">
        Cetak {{ cards.length }} label
      </button>
    </div>
    <div class="grid">
      <figure v-for="card in cards" :key="card.name + card.amount" class="ticket small">
        <div class="qr" v-html="card.svg" />
        <figcaption>
          <strong>{{ card.name }}</strong>
          <span class="price">{{ rupiah(card.amount) }}</span>
          <small>{{ merchant }}</small>
        </figcaption>
      </figure>
    </div>
  </div>
</template>
