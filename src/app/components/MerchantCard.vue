<script setup lang="ts">
import type { Issue, QrisInfo } from "../../lib/index.js";
import { rupiah } from "../qr";

defineProps<{ info: QrisInfo; issues: Issue[] }>();
</script>

<template>
  <div class="merchant">
    <dl>
      <dt>Nama</dt>
      <dd>{{ info.merchantName ?? "-" }}</dd>
      <dt>Kota</dt>
      <dd>{{ info.merchantCity ?? "-" }} {{ info.postalCode ?? "" }}</dd>
      <dt>NMID</dt>
      <dd>{{ info.nmid ?? "-" }}</dd>
      <dt>Kriteria</dt>
      <dd>{{ info.criteriaLabel ?? info.criteria ?? "-" }}</dd>
      <dt>Jenis</dt>
      <dd>{{ info.initiation === "dynamic" ? "Dinamis (nominal tetap)" : info.initiation === "static" ? "Statis" : "Tidak diketahui" }}</dd>
      <dt v-if="info.amount">Nominal</dt>
      <dd v-if="info.amount">{{ rupiah(info.amount) }}</dd>
      <dt>Penerbit</dt>
      <dd>
        <span v-for="a in info.accounts" :key="a.tag" class="chip">{{ a.globalId }}</span>
      </dd>
      <dt>CRC</dt>
      <dd :class="info.crc.valid ? 'good' : 'bad'">{{ info.crc.valid ? "Cocok" : "Tidak cocok" }}</dd>
    </dl>
    <ul v-if="issues.length" class="issues">
      <li v-for="(issue, i) in issues" :key="i" :class="issue.level">{{ issue.message }}</li>
    </ul>
    <p v-else class="good">Tidak ada masalah ditemukan.</p>
  </div>
</template>
