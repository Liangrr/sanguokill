<script setup lang="ts">
defineProps<{rows:Array<{hero:string,role:string,damage:number,kills:number,healing:number}>}>()
</script>
<template>
  <table class="matchScores">
    <thead><tr><th>武将 · 身份</th><th>伤害</th><th>击杀</th><th>治疗</th></tr></thead>
    <tbody><tr v-for="(r,i) in rows" :key="i"><th>{{r.hero}}<small> {{r.role}}</small></th><td>{{r.damage}}</td><td>{{r.kills}}</td><td>{{r.healing}}</td></tr></tbody>
  </table>
</template>
<style>
.matchScores{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums;margin:10px 0;color:var(--white)}
.matchScores th,.matchScores td{padding:7px 5px;text-align:center;border-bottom:1px solid var(--hair);font-weight:400}
.matchScores th:first-child{text-align:left}.matchScores thead th{color:var(--gold);white-space:nowrap}
.matchScores small{color:#b3c6ce}.matchScores .mine{color:var(--gold);background:#dbac551f}
</style>
