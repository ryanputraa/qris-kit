<script setup lang="ts">
import { computed, ref } from "vue";
import { decode, validate, type QrisInfo } from "../lib/index.js";
import { SAMPLE_STATIC } from "../lib/fixtures.js";
import ChargeQr from "./components/ChargeQr.vue";
import MerchantCard from "./components/MerchantCard.vue";
import PayloadInput from "./components/PayloadInput.vue";
import PriceSheet from "./components/PriceSheet.vue";

const payload = ref("");
const tab = ref<"charge" | "sheet">("charge");

const issues = computed(() => (payload.value ? validate(payload.value) : []));
const errors = computed(() => issues.value.filter((i) => i.level === "error" && i.code !== "static-amount"));
const info = computed<QrisInfo | null>(() => {
  if (!payload.value) return null;
  try {
    return decode(payload.value);
  } catch {
    return null;
  }
});
const usable = computed(() => info.value !== null && errors.value.length === 0);

function useSample() {
  payload.value = SAMPLE_STATIC;
}
</script>

<template>
  <header class="top">
    <h1>QRIS Kit</h1>
    <p>
      Cek QRIS, tambahkan nominal ke QRIS statis, dan cetak label harga. Semua diproses di
      browser Anda; tidak ada data yang dikirim ke server.
    </p>
  </header>

  <main>
    <section class="panel">
      <h2>1. QRIS toko Anda</h2>
      <PayloadInput v-model="payload" @sample="useSample" />
    </section>

    <section v-if="payload" class="panel">
      <h2>2. Hasil pemeriksaan</h2>
      <p v-if="!info" class="bad">Kode ini tidak bisa dibaca sebagai QRIS.</p>
      <MerchantCard v-else :info="info" :issues="issues" />
    </section>

    <section v-if="usable" class="panel">
      <h2>3. Buat QR dengan nominal</h2>
      <nav class="tabs">
        <button :class="{ on: tab === 'charge' }" @click="tab = 'charge'">Satu nominal</button>
        <button :class="{ on: tab === 'sheet' }" @click="tab = 'sheet'">Lembar label harga</button>
      </nav>
      <ChargeQr v-if="tab === 'charge'" :payload="payload" :merchant="info?.merchantName ?? ''" />
      <PriceSheet v-else :payload="payload" :merchant="info?.merchantName ?? ''" />
    </section>
  </main>

  <footer class="foot">
    <p>
      QR dengan nominal memudahkan pembeli, tetapi selalu cek notifikasi pembayaran yang masuk.
      Beberapa aplikasi pembayaran mungkin tidak menerima QR yang dibuat dari QRIS statis.
    </p>
  </footer>
</template>
