<script setup lang="ts">
import { ref } from "vue";
import { readQrFromFile } from "../qr";

const model = defineModel<string>({ required: true });
const emit = defineEmits<{ sample: [] }>();
const message = ref("");
const reading = ref(false);

async function onFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  reading.value = true;
  message.value = "";
  try {
    const text = await readQrFromFile(file);
    if (text) {
      model.value = text;
    } else {
      message.value = "QR tidak terbaca. Coba foto yang lebih terang dan lurus, atau tempel teks QRIS.";
    }
  } catch {
    message.value = "Gambar tidak bisa dibuka.";
  } finally {
    reading.value = false;
  }
}
</script>

<template>
  <div class="input">
    <label class="upload">
      <input type="file" accept="image/*" @change="onFile" />
      <span>{{ reading ? "Membaca…" : "Unggah foto atau tangkapan layar QRIS" }}</span>
    </label>
    <p class="or">atau tempel isi QRIS:</p>
    <textarea
      v-model.trim="model"
      rows="4"
      spellcheck="false"
      placeholder="000201010211…"
      aria-label="Isi QRIS"
    />
    <p v-if="message" class="bad">{{ message }}</p>
    <button class="link" type="button" @click="emit('sample')">Pakai contoh QRIS (bukan akun asli)</button>
  </div>
</template>
