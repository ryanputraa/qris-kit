<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { formatPercent, parseRupiah, toDynamic, type Fee } from "../../lib/index.js";
import { amountErrorText } from "../i18n";
import { canShareFiles, download, fileName, rupiah, ticketPng, toSvg } from "../qr";

/** Inline handlers such as onclick="..." are blocked by the page's Content Security Policy. */
const print = (): void => window.print();

const props = defineProps<{ payload: string; merchant: string; currentAmount?: string | undefined }>();

const QUICK = ["10.000", "20.000", "25.000", "50.000", "100.000"];
const amountText = ref("");
const feeType = ref<"none" | "fixed" | "percent" | "prompt">("none");
const feeText = ref("");
const bill = ref("");
const svg = ref("");
const notice = ref("");
const shareable = canShareFiles();

const result = computed(() => {
  if (!amountText.value.trim()) return { payload: "", amount: "", error: "" };
  let amount: string;
  try {
    amount = parseRupiah(amountText.value);
  } catch (err) {
    return { payload: "", amount: "", error: amountErrorText((err as Error).message) };
  }
  let fee: Fee | undefined;
  try {
    if (feeType.value === "prompt") fee = { type: "prompt" };
    if (feeType.value === "fixed" && feeText.value.trim()) fee = { type: "fixed", value: parseRupiah(feeText.value) };
    if (feeType.value === "percent" && feeText.value.trim()) fee = { type: "percent", value: formatPercent(feeText.value) };
  } catch (err) {
    return { payload: "", amount, error: amountErrorText((err as Error).message, "biaya") };
  }
  try {
    const payload = toDynamic(props.payload, { amount, fee, billNumber: bill.value.trim() || undefined });
    return { payload, amount, error: "" };
  } catch (err) {
    return { payload: "", amount, error: (err as Error).message };
  }
});

const feeLabel = computed(() => {
  const r = result.value;
  if (!r.payload) return "";
  const text = feeText.value.trim();
  if (feeType.value === "fixed" && text) return `+ biaya ${rupiah(parseRupiah(text))}`;
  if (feeType.value === "percent" && text) return `+ biaya ${formatPercent(text).replace(".", ",")}%`;
  if (feeType.value === "prompt") return "+ tip sesuai pembeli";
  return "";
});

// Render the newest QR only: a slow earlier render must not overwrite a later one.
let renderId = 0;
watch(
  () => result.value.payload,
  async (payload) => {
    const id = ++renderId;
    const out = payload ? await toSvg(payload) : "";
    if (id === renderId) svg.value = out;
  },
  { immediate: true },
);

function flash(text: string): void {
  notice.value = text;
  setTimeout(() => {
    if (notice.value === text) notice.value = "";
  }, 2000);
}

async function png(): Promise<Blob> {
  return ticketPng(result.value.payload, props.merchant, rupiah(result.value.amount));
}

async function savePng(): Promise<void> {
  download(await png(), fileName("qris", props.merchant, result.value.amount));
}

async function share(): Promise<void> {
  const name = fileName("qris", props.merchant, result.value.amount);
  const file = new File([await png()], name, { type: "image/png" });
  try {
    await navigator.share({ files: [file], title: `${props.merchant} ${rupiah(result.value.amount)}` });
  } catch {
    /* the person closed the share sheet */
  }
}

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(result.value.payload);
    flash("Teks QRIS tersalin.");
  } catch {
    flash("Tidak bisa menyalin; pilih teks di bawah secara manual.");
  }
}
</script>

<template>
  <div class="charge">
    <form class="no-print" @submit.prevent>
      <p v-if="currentAmount" class="note warn">
        QR ini sudah berisi nominal {{ rupiah(currentAmount) }}. Nominal baru akan menggantikannya.
      </p>
      <label class="amount">
        <span>Nominal yang harus dibayar</span>
        <input
          v-model="amountText"
          inputmode="decimal"
          enterkeyhint="done"
          autocomplete="off"
          placeholder="Rp 25.000"
          data-test="amount"
        />
      </label>
      <div class="chips" role="group" aria-label="Nominal cepat">
        <button v-for="q in QUICK" :key="q" type="button" class="chip-button" @click="amountText = q">{{ q }}</button>
      </div>
      <details class="more">
        <summary>Opsi lanjutan: biaya tambahan, no. tagihan</summary>
        <div class="grid-2">
          <label>
            <span>Biaya tambahan</span>
            <select v-model="feeType">
              <option value="none">Tidak ada</option>
              <option value="fixed">Rupiah tetap</option>
              <option value="percent">Persen</option>
              <option value="prompt">Pembeli isi tip sendiri</option>
            </select>
          </label>
          <label v-if="feeType === 'fixed' || feeType === 'percent'">
            <span>{{ feeType === "fixed" ? "Biaya (Rp)" : "Biaya (%)" }}</span>
            <input v-model="feeText" inputmode="decimal" :placeholder="feeType === 'fixed' ? '1.000' : '0,7'" />
          </label>
          <label>
            <span>No. tagihan (opsional)</span>
            <input v-model="bill" maxlength="25" autocomplete="off" placeholder="INV-0042" />
          </label>
        </div>
        <p class="hint">Tidak semua aplikasi pembayaran menampilkan biaya tambahan atau no. tagihan.</p>
      </details>
    </form>

    <p v-if="result.error" class="note bad" role="alert">{{ result.error }}</p>

    <div v-if="!amountText.trim()" class="placeholder no-print">
      Isi nominal untuk membuat QR. Contoh: <b>25000</b>, <b>Rp 25.000</b> atau <b>25rb</b>.
    </div>

    <figure v-if="svg && result.payload" class="ticket big">
      <figcaption class="merchant">{{ merchant }}</figcaption>
      <div class="qr" role="img" :aria-label="`QR pembayaran ${rupiah(result.amount)}`" v-html="svg" />
      <div class="price">{{ rupiah(result.amount) }}</div>
      <div v-if="feeLabel" class="fee">{{ feeLabel }}</div>
      <div class="scan">Scan dengan aplikasi bank atau e-wallet</div>
    </figure>

    <div v-if="svg && result.payload" class="actions no-print">
      <button v-if="shareable" type="button" class="primary" @click="share">Bagikan</button>
      <button type="button" :class="{ primary: !shareable }" @click="savePng">Unduh gambar</button>
      <button type="button" @click="copy">Salin teks</button>
      <button type="button" @click="print">Cetak</button>
    </div>
    <p v-if="notice" class="note good no-print" role="status">{{ notice }}</p>
    <details v-if="result.payload" class="payload no-print">
      <summary>Teks QRIS baru</summary>
      <code>{{ result.payload }}</code>
    </details>
  </div>
</template>
