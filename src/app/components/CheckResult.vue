<script setup lang="ts">
import { computed } from "vue";
import { explain, type ExplainedField, type Issue, type QrisInfo } from "../../lib/index.js";
import { issueText } from "../i18n";
import { shownAmount, visible } from "../qr";

const props = defineProps<{ payload: string; info: QrisInfo | null; issues: Issue[] }>();

const errors = computed(() => props.issues.filter((i) => i.level === "error"));
const warnings = computed(() => props.issues.filter((i) => i.level === "warning"));
const status = computed(() => (errors.value.length ? "bad" : warnings.value.length ? "warn" : "good"));

const fields = computed<ExplainedField[]>(() => {
  try {
    return explain(props.payload);
  } catch {
    return [];
  }
});
const rows = computed(() => {
  const out: Array<ExplainedField & { depth: number }> = [];
  const walk = (list: ExplainedField[], depth: number): void => {
    for (const f of list) {
      out.push({ ...f, depth });
      if (f.children) walk(f.children, depth + 1);
    }
  };
  walk(fields.value, 0);
  return out;
});

const kind = computed(() => {
  switch (props.info?.initiation) {
    case "static":
      return "Statis: pembeli mengetik nominal";
    case "dynamic":
      return "Dinamis: nominal sudah terisi";
    default:
      return "Tidak diketahui";
  }
});
const issuers = computed(() => props.info?.accounts.filter((a) => a.globalId !== "ID.CO.QRIS.WWW") ?? []);
const fee = computed(() => {
  const f = props.info?.fee;
  if (!f) return "";
  if (f.type === "prompt") return "Pembeli diminta mengisi tip";
  return f.type === "fixed" ? `+ ${shownAmount(f.value)}` : `+ ${visible(f.value).replace(".", ",")}%`;
});
</script>

<template>
  <div class="result" aria-live="polite">
    <div class="status" :class="status">
      <template v-if="status === 'good'">
        <strong>QRIS valid.</strong> Struktur dan checksum cocok.
      </template>
      <template v-else-if="status === 'warn'">
        <strong>QRIS bisa dipakai,</strong> dengan {{ warnings.length }} catatan.
      </template>
      <template v-else>
        <strong>QRIS ini bermasalah.</strong> Perbaiki dulu sebelum dipakai atau dicetak.
      </template>
    </div>

    <ul v-if="issues.length" class="issues">
      <li v-for="(issue, i) in issues" :key="i" :class="issue.level">
        <span>{{ issueText(issue) }}</span>
        <small>{{ visible(issue.message) }}</small>
      </li>
    </ul>

    <dl v-if="info" class="facts">
      <div class="wide">
        <dt>Nama merchant</dt>
        <dd class="name">{{ visible(info.merchantName ?? "-") }}</dd>
      </div>
      <div v-if="info.alternateLanguage?.merchantName" class="wide">
        <dt>Nama di bahasa lain (field 64)</dt>
        <dd>{{ visible(info.alternateLanguage.merchantName) }}</dd>
      </div>
      <div>
        <dt>Kota</dt>
        <dd>{{ visible([info.merchantCity, info.postalCode].filter(Boolean).join(" ") || "-") }}</dd>
      </div>
      <div>
        <dt>NMID</dt>
        <dd class="mono">{{ visible(info.nmid ?? "-") }}</dd>
      </div>
      <div>
        <dt>Jenis QR</dt>
        <dd>{{ kind }}</dd>
      </div>
      <div>
        <dt>Skala usaha</dt>
        <dd>{{ visible(info.criteriaLabel ?? info.criteria ?? "-") }}</dd>
      </div>
      <div v-if="info.amount">
        <dt>Nominal</dt>
        <dd>{{ shownAmount(info.amount) }}</dd>
      </div>
      <div v-if="fee">
        <dt>Tip / biaya tambahan</dt>
        <dd data-test="fee">{{ fee }}</dd>
      </div>
      <div>
        <dt>Checksum (CRC)</dt>
        <dd :class="info.crc.valid ? 'good' : 'bad'">
          {{ info.crc.valid ? "Cocok" : "Tidak cocok" }}
          <span class="mono muted">{{ visible(info.crc.value ?? "") }}</span>
        </dd>
      </div>
      <div class="wide">
        <dt>Penyedia (PJSP)</dt>
        <dd>
          <span v-for="a in issuers" :key="a.tag" class="chip mono">{{ visible(a.globalId ?? `tag ${a.tag}`) }}</span>
          <span v-if="!issuers.length">-</span>
        </dd>
      </div>
    </dl>

    <details v-if="rows.length" class="fields">
      <summary>Rincian teknis: semua {{ rows.length }} field</summary>
      <p class="hint">Nama field mengikuti standar EMVCo yang dipakai QRIS.</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Tag</th>
              <th>Field</th>
              <th>Isi</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.path" :class="{ parent: row.children }">
              <td class="mono" :style="{ paddingLeft: `${0.5 + row.depth}rem` }">{{ row.path }}</td>
              <td>{{ row.name }}</td>
              <td class="mono value">
                <template v-if="!row.children">{{ visible(row.value) }}</template>
                <small v-if="row.meaning">{{ row.meaning }}</small>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </div>
</template>
