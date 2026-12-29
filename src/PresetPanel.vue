<script setup lang="ts">
import {ref} from 'vue'
import {levels} from './session'
import {loadTemplate,saveTemplate,templates} from './preferences'
import {poolName} from '../shared/pool'
const label=ref('')
</script>
<template>
  <details class="extraRules">
    <summary>房间模板 · {{templates.length}}</summary>
    <p>保存在本机，包含人数、玩法、难度、武将池和选将方式。</p>
    <div class="presetLine" v-for="(t,i) of templates" :key="t.label">
      <button @click="loadTemplate(t)">{{t.label}} · {{t.n}} 人 · {{levels[t.level]}} · {{t.mode==='nation'?'国战':poolName(t.roster)+' · '+(!t.manual?'全员随机':t.roster.free?'全池自选':'随机候选')}}</button>
      <button @click="templates.splice(i,1)">删除</button>
    </div>
    <div class="presetLine"><input v-model="label" maxlength="18" placeholder="模板名称"/><button @click="saveTemplate(label)">保存当前设置</button></div>
  </details>
</template>
<style>
.extraRules{margin:8px 0;border-block:1px solid var(--hair);padding:8px 0;font-size:14px}
.extraRules summary{cursor:pointer;color:var(--gold);line-height:1.8}
.presetLine{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
.presetLine input{flex:1;min-width:90px;padding:8px;margin:0;font-size:14px}
.presetLine button,.draft .redraw,.redraw{color:var(--gold);border:1px solid var(--hair);border-radius:5px;padding:5px 9px;min-height:34px;font-size:13px}
.presetLine button:disabled{opacity:.5}
</style>
