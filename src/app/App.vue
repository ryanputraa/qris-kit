<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { decode, validate, type QrisInfo } from "../lib/index.js";
import { SAMPLE_STATIC } from "../lib/fixtures.js";
import ChargeQr from "./components/ChargeQr.vue";
import CheckResult from "./components/CheckResult.vue";
import PayloadInput from "./components/PayloadInput.vue";
import PriceSheet from "./components/PriceSheet.vue";

const STORAGE_KEY = "qris-kit:payload";
const REPO = "https://github.com/ryanputraa/qris-kit";

const payload = ref(localStorage.getItem(STORAGE_KEY) ?? "");
const tab = ref<"charge" | "sheet">("charge");

watch(payload, (value) => {
  if (value) localStorage.setItem(STORAGE_KEY, value);
  else localStorage.removeItem(STORAGE_KEY);
});

const issues = computed(() => (payload.value ? validate(payload.value) : []));
const usable = computed(() => payload.value !== "" && !issues.value.some((i) => i.level === "error"));
const info = computed<QrisInfo | null>(() => {
  if (!payload.value) return null;
  try {
    return decode(payload.value);
  } catch {
    return null;
  }
});
const isSample = computed(() => payload.value === SAMPLE_STATIC);
const merchant = computed(() => info.value?.merchantName ?? "");
</script>

<template>
  <header class="top no-print">
    <div class="brand">
      <svg class="logo" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="8" />
        <path d="M7 7h7v7H7zM18 7h7v7h-7zM7 18h7v7H7zM18 18h3v3h-3zM22 22h3v3h-3zM18 22h3v3h-3zM22 18h3v3h-3z" />
      </svg>
      <div>
        <h1>QRIS Kit</h1>
        <p class="tagline">Cek QRIS, tambahkan nominal, cetak label harga.</p>
      </div>
    </div>
    <p class="privacy">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 9.6 8 11 4.6-1.4 8-6 8-11V5z" /></svg>
      Diproses di perangkat Anda. Tidak ada data yang dikirim ke server.
    </p>
  </header>

  <main>
    <section class="panel no-print" aria-labelledby="step1">
      <h2 id="step1"><span class="step">1</span> QRIS toko Anda</h2>
      <PayloadInput v-model="payload" @sample="payload = SAMPLE_STATIC" />
    </section>

    <section v-if="!payload" class="panel intro no-print">
      <h2>Untuk apa?</h2>
      <ol class="how">
        <li><b>Cek keaslian.</b> Lihat nama merchant, NMID dan checksum sebelum stiker QRIS dicetak atau ditempel.</li>
        <li><b>QR dengan nominal.</b> Pembeli tinggal scan dan bayar, tanpa mengetik jumlah.</li>
        <li><b>Label harga.</b> Satu QR untuk tiap produk, siap dicetak di kertas A4.</li>
      </ol>
      <p class="hint">
        Mulai dengan foto QRIS statis toko Anda (stiker dari bank atau e-wallet), atau coba contoh di atas.
      </p>
    </section>

    <section v-if="payload" class="panel no-print" aria-labelledby="step2">
      <h2 id="step2"><span class="step">2</span> Hasil pemeriksaan</h2>
      <p v-if="isSample" class="note warn">Ini contoh dengan data karangan. QR-nya tidak bisa menerima uang.</p>
      <CheckResult :payload="payload" :info="info" :issues="issues" />
    </section>

    <section v-if="usable" class="panel make" aria-labelledby="step3">
      <h2 id="step3" class="no-print"><span class="step">3</span> Buat QR dengan nominal</h2>
      <div class="tabs no-print" role="tablist">
        <button role="tab" type="button" :aria-selected="tab === 'charge'" :class="{ on: tab === 'charge' }" @click="tab = 'charge'">
          Satu nominal
        </button>
        <button role="tab" type="button" :aria-selected="tab === 'sheet'" :class="{ on: tab === 'sheet' }" @click="tab = 'sheet'">
          Label harga
        </button>
      </div>
      <ChargeQr v-if="tab === 'charge'" :payload="payload" :merchant="merchant" :current-amount="info?.amount" />
      <PriceSheet v-else :payload="payload" :merchant="merchant" />
    </section>
  </main>

  <footer class="foot no-print">
    <h2>Perlu diketahui</h2>
    <ul>
      <li>
        <b>Penerima dana tidak berubah.</b> QRIS Kit hanya menambahkan nominal; data akun merchant disalin apa adanya.
        Bandingkan nama dan NMID di hasil pemeriksaan dengan data toko Anda.
      </li>
      <li>
        <b>Selalu cek notifikasi.</b> Anggap pembayaran sah hanya jika notifikasi dari bank atau aplikasi Anda masuk.
        Uji dulu dengan nominal kecil; sebagian aplikasi mungkin menolak QR dinamis yang dibuat dari QRIS statis.
      </li>
      <li>
        <b>Privasi.</b> Semua proses berjalan di browser. Daftar produk dan QRIS terakhir disimpan di perangkat ini saja.
      </li>
      <li>
        QRIS Kit adalah alat independen, tidak berafiliasi dengan Bank Indonesia, ASPI atau penyedia pembayaran mana pun.
      </li>
    </ul>
    <p class="meta">
      Kode sumber terbuka (MIT): <a :href="REPO">github.com/ryanputraa/qris-kit</a> · English: library dan CLI untuk
      developer ada di README.
    </p>
  </footer>
</template>
