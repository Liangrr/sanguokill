<script setup lang="ts">
import {tabStore} from './browserStorage'
import {onUnmounted,ref,watch} from 'vue'
import {officers} from '../shared/book'
import type {ClassicView} from '../shared/classic'
import {portraitStyle} from './portraits'
const props=defineProps<{v:ClassicView,fast:boolean}>()
const show=ref<{id:number,text:string,mode:string}|null>(null)
let timer=0
function flash(id:number,text:string,mode:string){
  if(props.fast||matchMedia('(prefers-reduced-motion: reduce)').matches)return
  clearTimeout(timer);show.value={id,text,mode}
  timer=window.setTimeout(()=>show.value=null,1150)
}
watch(()=>props.v.started,()=>{
  const gods=props.v.ps.map(p=>p.hero).filter(id=>officers[id].group===3)
  if(!gods.length||props.v.round!==1||props.v.events.length>3)return
  const key='arrival-'+props.v.started
  if(!tabStore.getItem(key)){
    tabStore.setItem(key,'1')
    flash(gods.includes(props.v.ps[props.v.me].hero)?props.v.ps[props.v.me].hero:gods[0],'神将出阵','arrival')
  }
},{immediate:true})
watch(()=>props.v.events.at(-1)?.seq,(_,prev)=>{
  const awakened=['拜印','志继','魂姿','返乡'],limited=['涅槃','绽火','业炎']
  const e=props.v.events.find(e=>e.seq>(prev??0)&&(awakened.includes(e.name)||limited.includes(e.name)))
  if(e)flash(props.v.ps[e.by].hero,(awakened.includes(e.name)?'觉醒 · ':'限定 · ')+e.name,awakened.includes(e.name)?'wake':'limit')
})
onUnmounted(()=>clearTimeout(timer))
</script>
<template>
  <aside v-if="show" class="triumph" :class="show.mode" :key="show.text" aria-hidden="true">
    <i :style="portraitStyle(show.id)"></i><div><small>{{officers[show.id].name}}</small>{{show.text}}</div>
  </aside>
</template>
<style scoped>
.triumph{--glow:#ffd587;pointer-events:none;position:absolute;z-index:9;inset:43% auto auto 50%;translate:-50% -50%;width:min(75vw,440px);height:clamp(60px,13vh,125px);display:flex;align-items:center;justify-content:center;gap:6%;font:clamp(21px,5vmin,45px) var(--brush);color:var(--glow);text-shadow:0 3px 2px #000,0 0 15px var(--glow);background:linear-gradient(90deg,transparent,#101821eb 21% 79%,transparent);animation:arrive 1.15s both}
.wake{--glow:#95ffed}.limit{--glow:#ff915b}
.triumph:after{content:'';position:absolute;inset:0 5%;border-block:1px solid var(--glow);mask-image:linear-gradient(90deg,transparent,#000 25% 75%,transparent);animation:flare .48s both}
i{height:115%;aspect-ratio:.76;mask-image:linear-gradient(to top,transparent,#000 19% 91%,transparent)}
small{display:block;color:#fff5d6;font:50% var(--serif);letter-spacing:.3em}
@keyframes arrive{0%{opacity:0;transform:translateX(-15%)}20%,72%{opacity:1;transform:none}100%{opacity:0;transform:translateX(9%)}}
@keyframes flare{from{transform:scaleX(.1)}to{transform:scaleX(1)}}
</style>
