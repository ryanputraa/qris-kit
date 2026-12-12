<script setup lang="ts">
import { computed, ref, watchEffect } from "vue";
import { parseRupiah, toDynamic, type Fee } from "../../lib/index.js";
import { download, rupiah, toPngDataUrl, toSvg } from "../qr";

const props = defineProps<{ payload: string; merchant: string }>();
const amountText = ref("");
const feeType = ref<"none" | "fixed" | "percent">("none");
const feeText = ref("");
const bill = ref("");
const svg = ref("");
const copied = ref(false);

const result = computed(() => {
  if (!amountText.value) return { payload: "", amount: "", error: "" };
  try {
    const amount = parseRupiah(amountText.value);
    let fee: Fee | undefined;
    if (feeType.value === "fixed" && feeText.value) fee = { type: "fixed", value: parseRupiah(feeText.value) };
    if (feeType.value === "percent" && feeText.value) fee = { type: "percent", value: feeText.value.replace(",", ".") };
    const payload = toDynamic(props.payload, { amount, fee, billNumber: bill.value || undefined });
    return { payload, amount, error: "" };
  } catch (err) {
    return { payload: "", amount: "", error: (err as Error).message };
  }
});

watchEffect(async () => {
  svg.value = result.value.payload ? await toSvg(result.value.payload) : "";
});

async function savePng() {
  const url = await toPngDataUrl(result.value.payload);
  download(url, `qris-${result.value.amount}.png`);
}

async function copy() {
  await navigator.clipboard.writeText(result.value.payload);
  copied.value = true;
  setTimeout(() => (copied.value = false), 1500);
}
</script>

<template>
  <div class="charge">
    <form class="fields" @submit.prevent>
      <label>Nominal <input v-model="amountText" inputmode="decimal" placeholder="Rp 25.000" /></label>
      <label>
        Biaya tambahan
        <select v-model="feeType">
          <option value="none">Tidak ada</option>
          <option value="fixed">Rupiah tetap</option>
          <option value="percent">Persen</option>
        </select>
      </label>
      <label v-if="feeType !== 'none'">
        {{ feeType === "fixed" ? "Biaya (Rp)" : "Biaya (%)" }}
        <input v-model="feeText" inputmode="decimal" />
      </label>
      <label>No. tagihan (opsional) <input v-model="bill" maxlength="25" /></label>
    </form>
    <p v-if="result.error" class="bad">{{ result.error }}</p>
    <figure v-if="svg" class="ticket">
      <div class="qr" v-html="svg" />
      <figcaption>
        <strong>{{ merchant }}</strong>
        <span class="price">{{ rupiah(result.amount) }}</span>
      </figcaption>
      <div class="actions">
        <button type="button" @click="savePng">Unduh PNG</button>
        <button type="button" @click="copy">{{ copied ? "Tersalin" : "Salin teks QRIS" }}</button>
      </div>
    </figure>
  </div>
</template>
