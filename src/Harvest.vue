<script setup lang="ts">
import {computed} from 'vue'
import type {ClassicView} from '../shared/classic'
import {card,face} from '../shared/classic'
import {officers as heroes,catalog} from '../shared/book'
import GeneralFace from './GeneralFace.vue'
import PaperCard from './PaperCard.vue'

const p=defineProps<{
  v:ClassicView,pool:NonNullable<ClassicView['harvest']>,size:[number,number],
  progress:string,seconds:number,locked:boolean,timed:boolean,bot:boolean,selected?:number
}>()
defineEmits<{select:[id:number],take:[]}>()
const mine=computed(()=>p.pool.choosing&&p.v.stage==='harvest')
const hero=(i:number)=>heroes[p.v.ps[i].hero].name
const available=(id:number)=>p.v.pool.includes(id)&&p.v.opts.some(o=>o.id==='pick'&&o.ids.includes(id))
const status=computed(()=>{
  const {actor,window,me}=p.v
  if(p.pool.choosing)return mine.value?'请选择一张牌':hero(actor)+'正在选牌'
  if(window)return hero(window.target)+(window.negated?'已被抵消':'即将选牌')+' · '+(actor===me?'是否无懈？':'等待无懈可击')
  return hero(actor)+'正在发动技能'
})
// Keep each exposed card in the same slot after a pick, including reconnects.
const grid=computed(()=>{
  const [w,h]=p.size,n=Math.max(1,p.pool.cards.length),upright=w/h<1.03
  const cols=Math.min(n,upright?(n<=9?3:4):n<=7||n<=9&&w*.84/n>=Math.max(56,h*.125)?n:Math.ceil(n/2))
  const rows=Math.ceil(n/cols)
  const gap=Math.min(w*.01,h*.008,9)
  const space=(w*(upright?.96:.84)-(cols-1)*gap)/cols
  const height=Math.min(h*.245,((h*(upright?.54:.51)-Math.min(115,h*.16))-(rows-1)*gap)/rows)
  const cw=Math.floor(Math.min(space,height*.735,205))
  return {'--cw':cw+'px','--cols':cols,'--gap':gap+'px','--strip':Math.max(cw*cols+(cols-1)*gap,Math.min(w*.88,h*.76))+'px'}
})
</script>

<template>
  <section class="harvest" :class="{picking:mine}" role="region" aria-label="五谷丰登" :style="grid">
    <h2>五谷丰登</h2>
    <div class="grainRows">
      <button v-for="(id,i) in pool.cards" :key="id" class="grain"
        :class="{taken:pool.taken[id]!=null,chosen:mine&&id===selected}"
        :data-card="id" :style="{'--delay':Math.min(i,6)*40+'ms'}"
        :title="catalog[card(id)].text" :disabled="locked||!mine||!available(id)"
        :aria-label="face(id)+card(id)+(pool.taken[id]!=null?' · '+hero(pool.taken[id])+'已取':'')"
        :aria-pressed="mine&&id===selected" @click="$emit('select',id)">
        <PaperCard :cid="id"/>
        <span v-if="pool.taken[id]!=null" class="holder"><GeneralFace :id="v.ps[pool.taken[id]].hero"/>{{hero(pool.taken[id])}}</span>
        <i v-if="mine&&id===selected" class="grainTick">✓</i>
      </button>
    </div>
    <div class="timerRail" :class="{endless:!timed}" :key="v.actor+'-'+v.pool.length+'-'+pool.choosing">
      <i :style="{width:timed?progress:'100%'}"/>
    </div>
    <div class="grainFoot" aria-live="polite">
      <GeneralFace :id="v.ps[v.actor].hero"/>
      <span>{{mine&&selected!=null?'已选 · '+card(selected):status}}<small v-if="timed&&!bot"> {{seconds}}s</small></span>
      <div v-if="mine" class="cActions"><button class="cUse" :disabled="locked||selected==null||!available(selected)" @click="$emit('take')">收入手牌</button></div>
      <small v-else class="leftCount">余 {{v.pool.length}} 张</small>
    </div>
  </section>
</template>

<style>
.harvest{
  position:absolute;left:0;right:0;top:40%;transform:translateY(-50%);z-index:3;
  padding:1.3dvh 0 1.65dvh;text-align:center;
  background:linear-gradient(90deg,#100b0ab0,#140f0bf0 30%,#1c140df0 70%,#100b0ab0);
  border-block:1px solid #e3bc7359;box-shadow:0 7px 24px #160c075c,inset 0 0 38px #09050548
}
.harvest h2{
  position:absolute;left:50%;top:0;transform:translate(-50%,-97%);width:max-content;
  font:clamp(22px,4.7dvh,65px)/1 var(--brush);letter-spacing:.13em;padding:.2em 1.7em .26em;
  color:#ffe492;text-shadow:0 2px #805024,0 3px 3px #090403,0 0 10px #905320;
  background:linear-gradient(100deg,transparent,#170e0bdd 15%,#2d2015f2 50%,#170e0bdd 85%,transparent)
}
.harvest h2:before,.harvest h2:after{content:"";width:.22em;height:.22em;transform:translateY(-50%) rotate(45deg);background:#d5a255;display:inline-block;vertical-align:middle;box-shadow:0 0 4px #fcbe49}
.harvest h2:before{margin-right:.48em}
.harvest h2:after{margin-left:.32em}
.grainRows{display:flex;flex-wrap:wrap;margin:auto;width:calc((var(--cw) + var(--gap))*var(--cols) - var(--gap) + 1px);gap:var(--gap);justify-content:center;align-items:center}
.classicBoard .grain{position:relative;display:block;flex:none;width:var(--cw);height:calc(var(--cw)*1.36);border-radius:5%;transition:transform .23s,filter .2s;animation:turnOver .32s var(--delay) backwards}
.grain.taken .rice{filter:brightness(.48) saturate(.48);transform:scale(.91);transition:.25s}
.grain.chosen{z-index:1;transform:translateY(-5%);box-shadow:0 0 0 2px #ffe99c,0 0 16px 4px #ffb41d}
.grain.chosen .rice{filter:brightness(1.08)}
.grainTick{position:absolute;right:-4%;bottom:-2%;color:#fffbd9;background:#9c2d12;border-radius:50%;border:2px solid #f3cf85;font-size:calc(var(--cw)*.22);width:1.45em;height:1.45em;line-height:1.3;box-shadow:0 2px 6px #180904}
.grain.chosen:after{content:"";position:absolute;inset:-8% 48%;background:linear-gradient(transparent,#f9b029,#fffbe3,#ffb020,transparent);transform:rotate(30deg);box-shadow:0 0 6px #f6a100;animation:glint .42s both;pointer-events:none}
.holder{position:absolute;bottom:3%;left:0;display:flex;align-items:center;background:#130a04ed;color:#ffdd90;width:100%;font-size:clamp(10px,calc(var(--cw)*.145),21px);gap:4%;text-shadow:var(--stroke);border-radius:3px;animation:cast .22s}
.holder .generalFace,.grainFoot .generalFace{border-radius:7%;border:1px solid #f5d67b;width:30%}
.harvest .timerRail{margin:1.6dvh auto .8dvh;width:var(--strip);height:clamp(8px,2.1dvh,24px);padding:2px}
.harvest .timerRail i{background:linear-gradient(#ffdd57,#fbb335 19%,#ed2d14 46%,#bd1013 68%,#e74c12 86%,#ffbd41)}
.grainFoot{width:var(--strip);max-width:96%;margin:auto;display:flex;color:#ffdc84;align-items:center;justify-content:space-between;gap:.2em;font:600 clamp(13px,2.25dvh,26px)/1.2 var(--serif);text-shadow:var(--stroke)}
.grainFoot .generalFace{width:clamp(27px,5.5dvh,65px)}
.grainFoot .cActions button{font-size:.87em;padding:.36em .72em;min-height:32px;min-width:5.7em}
.grainFoot small{color:#eedbb0;font-size:.8em;white-space:nowrap}
.upright .harvest{top:40%;z-index:4}
.classicBoard.upright .harvest~.sideKeys{bottom:calc(var(--handH) + 2*var(--pad))}
.classicBoard.upright .harvest~.commandZone .selfRow{visibility:hidden}
.classicBoard.upright .harvest~.commandZone .orders{bottom:calc(var(--handH) + 3*var(--pad) + 28px)}
.classicBoard.upright .grainFoot .cActions{width:auto;flex:none}
.classicBoard.upright .grainFoot .cActions button{padding:.44em .9em}
.classicBoard.fast .grain{animation-duration:.1s;animation-delay:0s}
.upright .grainFoot{font-size:clamp(13px,4vw,22px)}
.upright .grainFoot .generalFace{width:9vw}
.upright .harvest .timerRail{height:10px}
.upright .harvest h2{font-size:min(7.5vw,4dvh)}
@media(hover:hover){.grain:not(:disabled,:focus,.chosen):hover{transform:translateY(-3%);filter:brightness(1.08)}}
@keyframes turnOver{from{opacity:0;transform:translateY(-8%) perspective(440px) rotateY(-80deg)}}
@keyframes glint{from{opacity:0;translate:45% -19%}32%{opacity:1}to{opacity:0;translate:-40% 15%}}
@media(max-height:520px) and (orientation:landscape){
 .harvest{top:37%;padding:1.5dvh 0}
 .harvest h2{font-size:5.5dvh}
 .harvest .timerRail{margin:1.8dvh auto .8dvh}
}
@media(prefers-reduced-motion:reduce){.harvest *{animation:none!important;transition:none!important}}
.distress{font:clamp(16px,2.7dvh,32px)/1.3 var(--brush);background:linear-gradient(90deg,transparent,#521711e6 18% 82%,transparent);padding:.68em 2em;text-align:center;color:#ffe9b2;text-shadow:var(--stroke)}
</style>
