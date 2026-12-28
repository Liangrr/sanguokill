<script setup lang="ts">
import {computed} from 'vue'
import {chat} from './session'
import type {Box} from './table-layout'

const props=defineProps<{seats:Box[],width:number,me:number,upright:boolean}>()
const shown=computed(()=>chat.members.flatMap((id,i)=>{
  const line=chat.bubbles.get(id),box=props.seats[i]
  if(!line||!box)return []
  const center=box.x+box.w/2,mine=i===props.me
  // Dense rows and the two wings may have another portrait directly underneath.
  const crowded=props.seats.some((b,j)=>j!==i&&Math.abs(b.x+b.w/2-center)<(b.w+box.w)/2&&
    (mine?b.y<box.y&&b.y+b.h>box.y-65:b.y>box.y&&b.y<box.y+box.h+65))
  const inside=crowded||(mine&&props.upright&&props.width<400)
  const otherSpeaker=props.seats.some((b,j)=>j!==i&&chat.bubbles.has(chat.members[j])&&Math.abs(b.y-box.y)<55)
  const width=Math.min(202,inside||otherSpeaker?box.w+3:Math.max(102,box.w*1.5),props.width-12)
  const left=Math.max(6,Math.min(center-width/2,props.width-width-6))
  const top=inside?box.y+box.h-2:mine?box.y-6:box.y+box.h+5
  return [{line,mine,inside,style:{
    left:left+'px',width:width+'px',top:top+'px',
    '--tail':(center-left)+'px'
  }}]
}))
</script>
<template>
  <div v-for="b in shown" :key="b.line.seq" class="chatBubble" :class="{mine:b.mine,inside:b.inside}" :style="b.style" aria-hidden="true">
    <span>{{b.line.text}}</span>
  </div>
</template>
<style scoped>
.chatBubble{position:absolute;z-index:3;pointer-events:none;text-align:center;filter:drop-shadow(0 2px 4px #100904c7);animation:say .17s ease-out}
.chatBubble span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere;max-width:100%;width:fit-content;min-width:60%;margin:auto;padding:5px 9px;background:linear-gradient(#fdf2d9,#e9d2a4);border:1px solid #b3965a;border-radius:8px;color:#321d0f;font:600 clamp(12px,1.6vw,15px)/1.35 var(--serif)}
.chatBubble:before{content:"";position:absolute;top:-4px;left:var(--tail);width:9px;height:9px;background:#faf0d5;transform:translateX(-50%) rotate(45deg);border:solid #b3965a;border-width:1px 0 0 1px}
.mine,.inside{transform:translateY(-100%)}
.inside span{padding:3px 5px;font-size:12px}
.mine span{color:#fbf1cf;background:linear-gradient(#28514c,#163934);border-color:#daba86}
.mine:before{top:auto;bottom:-4px;transform:translateX(-50%) rotate(225deg);background:#163934;border-color:#daba86}
.mine.inside:before{top:-4px;bottom:auto;transform:translateX(-50%) rotate(45deg);background:#28514c}
@keyframes say{from{opacity:0;scale:.92}}
</style>
