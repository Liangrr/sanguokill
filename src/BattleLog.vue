<script setup lang="ts">
import {computed,ref,onUnmounted} from 'vue'
const props=defineProps<{archived?:boolean,lines:string[],remaining:number,discarded:number}>()
const position=ref<number|null>(null),running=ref(false),full=ref(false)
const current=computed(()=>Math.min(position.value??props.lines.length,props.lines.length))
const shown=computed(()=>props.lines.slice(full.value?0:Math.max(0,current.value-5),current.value).reverse())
let timer=0
function stop(){clearInterval(timer);running.value=false}
function jump(n:number){stop();position.value=n}
function play(){
  if(running.value)return stop()
  if(current.value>=props.lines.length)position.value=1
  running.value=true
  timer=window.setInterval(()=>{
    if(current.value>=props.lines.length)stop()
    else position.value=current.value+1
  },1100)
}
onUnmounted(stop)
</script>
<template>
  <h2>对局战报</h2>
  <p>牌堆 {{remaining}}　·　弃牌堆 {{discarded}}　·　记录 {{current}} / {{lines.length}}</p>
  <div v-if="lines.length>1" class="logControls">
    <button @click="play">{{running?'暂停':'回放'}}</button>
    <input type="range" min="1" :max="lines.length" :value="current" aria-label="战报进度" @input="jump(Number(($event.target as HTMLInputElement).value))"/>
    <button @click="stop();position=null">最新</button>
  </div>
  <small v-if="position!=null">{{archived?'历史战报 · 仅回放公开记录':'仅回放公开记录，对局继续进行'}}</small>
  <div class="event" v-for="(line,i) of shown" :key="current-i"><small>{{current-i}}</small>{{line}}</div>
  <button class="logMore" v-if="current>5" @click="full=!full">{{full?'最近五条':'展开完整战报'}}</button>
</template>
<style>
.logControls{display:flex;align-items:center;gap:12px}
.logControls input{flex:1;min-width:60px;accent-color:#edc373;margin:0;padding:0;cursor:pointer}
.logControls button,.logMore{color:#ffdb8c}
.event small{margin-right:10px;font-family:Georgia,serif;color:#e5bd73}
.logMore{width:100%}
</style>
