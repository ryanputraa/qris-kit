<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { readQrFromFile } from "../qr";

const model = defineModel<string>({ required: true });
const emit = defineEmits<{ sample: [] }>();
const message = ref("");
const reading = ref(false);
const dragging = ref(false);

async function readImage(file: Blob | undefined | null): Promise<void> {
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    message.value = "File ini bukan gambar. Pilih foto atau tangkapan layar QRIS.";
    return;
  }
  reading.value = true;
  message.value = "";
  try {
    const text = await readQrFromFile(file);
    if (text) {
      model.value = text.trim();
    } else {
      message.value =
        "QR tidak ditemukan di gambar ini. Coba foto yang lebih terang, lurus dan dekat, atau tempel teks QRIS di bawah.";
    }
  } catch {
    message.value = "Gambar tidak bisa dibuka. Coba format JPG atau PNG.";
  } finally {
    reading.value = false;
  }
}

function onFile(event: Event): void {
  const input = event.target as HTMLInputElement;
  void readImage(input.files?.[0]);
  input.value = "";
}

function onDrop(event: DragEvent): void {
  dragging.value = false;
  void readImage(event.dataTransfer?.files[0]);
}

/** A screenshot pasted anywhere on the page is read as a QR image. */
function onPaste(event: ClipboardEvent): void {
  const image = Array.from(event.clipboardData?.files ?? []).find((f) => f.type.startsWith("image/"));
  if (image) {
    event.preventDefault();
    void readImage(image);
  }
}

onMounted(() => window.addEventListener("paste", onPaste));
onBeforeUnmount(() => window.removeEventListener("paste", onPaste));
</script>

<template>
  <div class="input">
    <div
      class="drop"
      :class="{ over: dragging }"
      @dragover.prevent="dragging = true"
      @dragleave="dragging = false"
      @drop.prevent="onDrop"
    >
      <svg class="drop-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z" />
      </svg>
      <p class="drop-title">{{ reading ? "Membaca QR…" : "Foto atau unggah QRIS toko Anda" }}</p>
      <div class="drop-actions">
        <label class="button primary camera">
          <input type="file" accept="image/*" capture="environment" :disabled="reading" @change="onFile" />
          Ambil foto
        </label>
        <label class="button">
          <input type="file" accept="image/*" :disabled="reading" data-test="upload" @change="onFile" />
          Pilih gambar
        </label>
      </div>
      <p class="hint">Bisa juga seret gambar ke sini atau tempel tangkapan layar (Ctrl+V).</p>
    </div>

    <label class="paste-label" for="payload">Atau tempel teks QRIS</label>
    <textarea
      id="payload"
      v-model.trim="model"
      rows="3"
      spellcheck="false"
      autocapitalize="off"
      autocomplete="off"
      placeholder="00020101021126…"
    />
    <p v-if="message" class="note bad" role="alert">{{ message }}</p>
    <div class="row">
      <button class="link" type="button" data-test="sample" @click="emit('sample')">
        Coba dengan contoh QRIS (bukan akun asli)
      </button>
      <button v-if="model" class="link muted" type="button" @click="model = ''">Hapus</button>
    </div>
  </div>
</template>
