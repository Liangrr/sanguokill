<script setup lang="ts">
import {ref,watch,onMounted,onUnmounted} from 'vue'
import type {TableEvent} from '../shared/classic'
import type {Box} from './table-layout'
import {renderFx,type Visual} from './effects'

const props=defineProps<{events:TableEvent[],seats:Box[],alive:boolean[],width:number,height:number,fast?:boolean,preview?:boolean,match?:number}>()
const layer=ref<HTMLCanvasElement>()
let pending:Visual[]=[],frame=0
const still=matchMedia('(prefers-reduced-motion: reduce)')
function draw(now:number){
  const c=layer.value?.getContext('2d')
  if(!c)return
  const {width:w,height:h}=props,dpr=Math.min(2,window.devicePixelRatio)
  if(c.canvas.width!==Math.round(w*dpr)||c.canvas.height!==Math.round(h*dpr)){
    c.canvas.width=Math.round(w*dpr);c.canvas.height=Math.round(h*dpr)
  }
  c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h)
  pending=pending.filter(f=>now<f.at+f.duration)
  for(const f of pending)if(now>=f.at)renderFx(c,f,now,props.seats,props.alive,w,h,still.matches)
  frame=pending.length?requestAnimationFrame(draw):0
}
function show(events:TableEvent[]){
  const now=performance.now()
  for(const event of events){
    if(!props.preview){
      if(['展示','五谷丰登','桃园结义'].includes(event.name))continue
      // Wait for the counter window / choice before animating an actual transfer.
      if(!event.fxOnly&&['无中生有','顺手牵羊','过河拆桥','铁索连环','火攻'].includes(event.name))continue
      if(event.name==='闪电'&&!event.judge?.outcome.includes('伤害'))continue
    }
    const source=event.name==='取牌'?layer.value?.parentElement?.querySelector<HTMLElement>('.grain[data-card="'+event.cid+'"]'):null
    const r=source?.getBoundingClientRect(),b=layer.value?.getBoundingClientRect()
    const origin=r&&b?{x:r.x+r.width/2-b.x,y:r.y+r.height/2-b.y}:undefined
    pending.push({event,origin,at:now,duration:props.fast||still.matches?320:props.preview?1500:event.name==='取牌'?630:850})
  }
  pending=pending.slice(-6)
  if(!frame&&pending.length)frame=requestAnimationFrame(draw)
}
watch(()=>props.match,()=>{pending=[]})
watch(()=>props.events.at(-1)?.seq,(seq,previous)=>{
  if(seq&&seq>(previous??0))show(props.events.filter(e=>e.seq>(previous??0)))
},{flush:'pre'})
onMounted(()=>{if(props.preview)show(props.events)})
onUnmounted(()=>cancelAnimationFrame(frame))
</script>
<template><canvas ref="layer" class="cardFX" aria-hidden="true"/></template>
<style>
.cardFX{position:absolute;width:100%;height:100%;inset:0;pointer-events:none;z-index:4}
</style>
