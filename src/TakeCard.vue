<script setup lang="ts">
import {computed,ref} from 'vue'
import type {Choice,ClassicView} from '../shared/classic'
import {face} from '../shared/classic'
import {officers as heroes} from '../shared/book'
import GeneralFace from './GeneralFace.vue'
import PaperCard from './PaperCard.vue'

const props=defineProps<{
  v:ClassicView, take:NonNullable<ClassicView['taking']>, locked:boolean, timed:boolean, seconds:number
}>()
defineEmits<{submit:[id:string]}>()
const target=computed(()=>props.v.ps[props.v.focus].hero)
const zones=computed(()=>[
  {key:'hand',label:'手牌'}, {key:'gear',label:'装备'}, {key:'delay',label:'判定'}
].map(z=>({...z,items:props.v.opts.filter(o=>o.zone===z.key)})).filter(z=>z.items.length))
const columns=computed(()=>Math.min(7,Math.max(4,...zones.value.map(z=>z.items.length))))
const selected=ref<Choice>()
const description=(o:Choice)=>o.shown==null?o.label:face(o.shown)+' '+o.label
const verb=computed(()=>props.take.gain?'获得':'弃置')
</script>
<template>
  <div class="takeShade">
    <section class="takePanel" :style="{'--columns':columns}" role="dialog" aria-modal="true" :aria-label="take.name+'选牌'">
      <header>
        <GeneralFace :id="target"/>
        <div><h2>{{take.name}}</h2>
          <p>选择{{heroes[target].name}}的一张牌{{take.remaining>1?' · 还需选 '+take.remaining+' 张':''}}</p>
        </div>
        <strong v-if="timed" class="takeTime">{{seconds}}s</strong>
      </header>
      <div class="takeList">
        <div v-for="z in zones" :key="z.key" class="takeRow" :data-zone="z.key">
          <div class="zoneLabel">{{z.label}}<small>{{z.items.length}} 张</small></div>
          <div class="takeGroup">
            <button v-for="(o,i) in z.items" :key="o.id" class="takeChoice"
              :aria-pressed="selected?.id===o.id" :disabled="locked"
              :aria-label="z.key==='hand'?o.label:z.label+' '+description(o)"
              @click="selected=o">
              <span v-if="o.shown==null" class="hiddenFace"><i></i><b>{{i+1}}</b></span>
              <PaperCard v-else :cid="o.shown" :label="o.label"/>
              <i v-if="selected?.id===o.id" class="takeTick">✓</i>
            </button>
          </div>
        </div>
      </div>
      <div class="takeFoot">
        <div class="takeHint" aria-live="polite">{{selected?'已选 · '+description(selected):v.opts.some(o=>o.zone==='hand')?'手牌暗选，点选后确认':'点选一张牌后确认'}}</div>
        <div class="cActions">
          <button v-if="v.opts.some(o=>o.id==='pass')" class="cPass" :disabled="locked" @click="$emit('submit','pass')">放弃</button>
          <button class="cUse" :disabled="locked||!selected" @click="selected&&$emit('submit',selected.id)">确认{{verb}}</button>
        </div>
      </div>
    </section>
  </div>
</template>
<style>
.takeShade{position:absolute;inset:0;z-index:7;display:grid;place-items:center;background:#030a11ad;backdrop-filter:blur(2px);padding:2dvh 2vw;color:#ffe6af;font-size:clamp(14px,1.35vw,19px)}
.takePanel{--cw:clamp(46px,min(10.7vw,12.6dvh),112px);width:min(100%,calc((var(--cw) + .68em)*var(--columns) + 5.4em));max-width:96vw;max-height:94dvh;min-height:0;display:flex;flex-direction:column;border:1px solid #dbb67b;box-shadow:0 12px 42px #000a,inset 0 0 0 3px #261c16,inset 0 0 0 4px #daaa6038;background:linear-gradient(130deg,#32231c,#191310 64%,#30231a);border-radius:10px;animation:fadeStage .17s ease-out}
.takePanel header,.takeFoot{display:flex;gap:.8em;align-items:center;padding:.85em 1.25em}
.takePanel .generalFace{width:3.4em}
.takePanel h2{font:normal 1.92em/1.1 var(--brush);color:#ffe9a6;letter-spacing:.08em}
.takePanel header p{margin-top:.3em;font-size:.94em;color:#e5cba2}
.takeTime{margin-left:auto;color:#ffda77;font:600 1.25em Georgia,serif}
.takeList{min-height:0;overflow:auto;overscroll-behavior:contain;border-block:1px solid #b68c563d;background:#0e090962;scrollbar-color:#997449 transparent;scrollbar-width:thin}
.takeRow{display:flex;align-items:center;gap:1em;padding:.8em 1.2em}
.takeRow+.takeRow{border-top:1px solid #b68c5633}
.zoneLabel{flex:none;text-align:center;font-weight:600;letter-spacing:.09em}
.zoneLabel small{display:block;margin-top:.15em;font-size:.79em;font-weight:400;color:#bd9f75}
.takeGroup{display:flex;flex-wrap:wrap;gap:.63em}
.takePanel .takeChoice{position:relative;flex:none;width:var(--cw);height:calc(var(--cw)*1.35);border-radius:6%;transition:transform .15s}
.hiddenFace{display:grid;place-items:center;width:100%;height:100%;position:relative;border-radius:6%;border:1px solid #c9a462;box-shadow:inset 0 0 0 2px #09181c,inset 0 0 0 3px #cca8657d,0 2px 5px #0006;background:repeating-linear-gradient(45deg,#9dc8cf0d 0 1px,transparent 1px 4px),radial-gradient(ellipse,#2c515e,#0b212c 90%)}
.hiddenFace i{width:57%;aspect-ratio:1;background:url(/warhelm.svg) center/contain no-repeat;opacity:.9;transform:translateY(-8%)}
.hiddenFace b{position:absolute;bottom:6%;font:600 clamp(11px,calc(var(--cw)*.18),20px) Georgia,serif;color:#f6ce88}
.takeChoice[aria-pressed=true]{transform:translateY(-4px);outline:2px solid #ffdc72;box-shadow:0 0 15px #ffbd3a9e}
.takeTick{position:absolute;top:-.32em;right:-.3em;border-radius:50%;width:1.3em;line-height:1.3em;color:#331c0a;font-weight:800;background:#ffdf87;border:1px solid #683913;box-shadow:0 2px 6px #130d0b}
.takeFoot{justify-content:space-between}
.takeHint{font-size:.94em}
.takeFoot .cActions{width:auto;flex:none}
@media(max-width:600px),(max-height:520px){
  .takePanel{font-size:13px;--cw:clamp(44px,min(14vw,13.5dvh),76px)}
  .takeRow{padding:.68em .9em;gap:.7em}
  .takeGroup{gap:.54em}
  .takePanel header,.takeFoot{padding:.6em 1em;gap:.52em}
  .takePanel h2{font-size:1.6em}
  .takePanel .generalFace{width:2.75em}
  .takeFoot .cActions button{min-width:auto;white-space:nowrap;padding:.4em .8em}
}
@media(orientation:landscape) and (max-height:520px){
  .takePanel{width:min(90vw,calc((var(--cw) + .65em)*var(--columns) + 7em));--cw:clamp(39px,13.15dvh,73px)}
  .takePanel header>div{display:flex;align-items:center;gap:1em}
  .takeRow{padding:.38em 1.1em}
  .takePanel .generalFace{width:2.1em}
  .takePanel header,.takeFoot{padding:.51em 1em}
}
</style>
