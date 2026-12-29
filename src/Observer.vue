<script setup lang="ts">
import GeneralFace from './GeneralFace.vue'
import {officers} from '../shared/book'
import type {PublicBoard} from '../shared/room'
import {leave,offline} from './session'
defineProps<{board:PublicBoard}>()
</script>
<template>
  <main class="spectate">
    <section class="panel">
      <header><b>观战 · {{board.code}}</b><button class="secondary" @click="leave">退出观战</button></header>
      <h2>{{offline?'正在重连':board.paused?'全员离线 · 已暂停':board.winner?board.winner==='和局'?'和局':board.winner+'获胜':board.phase==='lobby'?'等待开战':board.phase==='draft'?'正在选将':'第 '+board.round+' 轮 · '+board.step}}</h2>
      <div class="gallery">
        <article v-for="(p,i) in board.seats" :key="i" :class="{acting:board.turn===i&&!board.winner,dead:p.dead}">
          <GeneralFace v-if="p.hero!=null" :id="p.hero"/>
          <div><b>{{i+1}} · {{p.hero!=null?officers[p.hero].name:p.name}}{{p.second==null?'':' / '+officers[p.second].name}}</b>
          <small>{{p.role||'身份未公开'}} {{!p.online?'· 离线':p.bot?'· 人机':''}}</small>
          <small v-if="p.hero!=null">{{p.dead?'阵亡':'体力 '+p.hp+'/'+p.max+' · 手牌 '+p.count}}{{p.linked?' · 连环':''}}</small></div>
        </article>
      </div>
      <ol><li v-for="(line,i) of board.lines" :key="i">{{line}}</li></ol>
      <small>仅展示公开牌局信息。观战不占用席位，也不计入战绩。</small>
    </section>
  </main>
</template>
<style scoped>
.spectate{position:fixed;inset:0;overflow:auto;display:grid;align-items:safe center;justify-items:center;padding:max(16px,env(safe-area-inset-top)) 12px 25px}
.panel{width:min(860px,100%)}header,article{display:flex;align-items:center;gap:10px}header{justify-content:space-between;margin-bottom:18px}
header button{width:auto;padding:8px 15px}.gallery{display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(min(100%,198px),1fr))}
article{background:#061c2566;padding:10px;border:1px solid #e4c99240;border-radius:7px}b{color:var(--gold)}
.acting{border-color:var(--gold);background:#99724133}.dead{opacity:.55}small{display:block;font-size:13px;line-height:1.7;color:#c1d4d2}
.generalFace{width:48px;height:48px;flex:none;border-radius:50%}ol{list-style:none;padding:0;font-size:14px;line-height:1.8}li:last-child{color:var(--gold)}
@media(max-width:520px){.gallery{grid-template-columns:1fr 1fr}article{display:block;padding:6px;font-size:13px}article small{font-size:11px}}
</style>
