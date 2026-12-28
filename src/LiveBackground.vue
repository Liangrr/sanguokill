<script setup lang="ts">
import {onMounted,onUnmounted,ref,watch} from 'vue'
import {riverLight} from './riverLight'

const props=defineProps<{night:boolean,quiet?:boolean}>()
const layer=ref<HTMLCanvasElement>()
const portrait=matchMedia('(orientation: portrait)')
let pending=0,elapsed=0,previous=0,next=0
let observer:ResizeObserver|undefined
let brush:CanvasRenderingContext2D|null
let scaleX=1,scaleY=1,dx=0,dy=0

function fit(){
  const canvas=layer.value
  if(!canvas||!brush)return
  const w=canvas.clientWidth,h=canvas.clientHeight
  if(!w||!h)return
  // Cap the drawing area even on Retina/4K. CSS still paints the full-resolution artwork.
  const scale=Math.min(devicePixelRatio,1.6,Math.sqrt(1120000/(w*h)))
  canvas.width=Math.round(w*scale)
  canvas.height=Math.round(h*scale)
  const aw=portrait.matches?941:1672,ah=portrait.matches?1672:941
  scaleX=canvas.width/aw;scaleY=canvas.height/ah
  dx=dy=0
  if(!props.night){
    const s=Math.max(w/aw,h/ah)
    const style=getComputedStyle(canvas.parentElement!)
    const anchor=(name:string)=>parseFloat(style.getPropertyValue(name))/100
    dx=(w-s*aw)*anchor('--art-x')*canvas.width/w
    dy=(h-s*ah)*anchor('--art-y')*canvas.height/h
    scaleX=s*canvas.width/w;scaleY=s*canvas.height/h
  }
  next=0
}
function animate(now:number){
  if(!brush||document.hidden)return
  pending=requestAnimationFrame(animate)
  if(now<next)return
  const interval=1000/(props.quiet?15:props.night?24:30)
  next=now+interval-Math.min(interval/2,now-next)
  if(previous)elapsed+=Math.min(100,now-previous)/1000
  previous=now
  brush.resetTransform()
  brush.clearRect(0,0,brush.canvas.width,brush.canvas.height)
  brush.setTransform(scaleX,0,0,scaleY,dx,dy)
  riverLight(brush,elapsed,portrait.matches,props.night)
}
function resume(){
  cancelAnimationFrame(pending)
  previous=next=0
  if(brush&&!document.hidden)pending=requestAnimationFrame(animate)
}
onMounted(()=>{
  const canvas=layer.value!
  brush=canvas.getContext('2d')
  if(!brush)return
  observer=new ResizeObserver(fit)
  observer.observe(canvas)
  portrait.addEventListener('change',fit)
  document.addEventListener('visibilitychange',resume)
  fit()
  resume()
})
watch(()=>props.night,fit,{flush:'post'})
onUnmounted(()=>{
  cancelAnimationFrame(pending)
  observer?.disconnect()
  portrait.removeEventListener('change',fit)
  document.removeEventListener('visibilitychange',resume)
  brush=null
})
</script>

<template><canvas ref="layer" class="liveBackground" aria-hidden="true"></canvas></template>
<style>
.liveBackground{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}
</style>
