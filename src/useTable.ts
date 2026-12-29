import {computed,ref,watch,onMounted,onUnmounted} from 'vue'
import {catalog} from '../shared/book.ts'
import {card,roles} from '../shared/classic.ts'
import type {ClassicView,TableEvent} from '../shared/classic.ts'
import {positions,arc} from './table-layout'
import type {Snap} from '../shared/room.ts'

export function useTable(p:{v:ClassicView,s:Snap},targets:{value:number[]},clock:{value:number},delta:{value:number},double:()=>boolean){
  const board=ref<HTMLElement>()
  const w=ref(innerWidth),h=ref(innerHeight)
  const layout=computed(()=>positions(w.value,h.value,p.v.ps.length,p.v.me))
  const vars=computed(()=>{
    const {middle,zoneTop,handH,handLeft,handRight,pad,ownW,ownH}=layout.value
    return {'--mid':middle+'px','--zoneTop':zoneTop+'px','--handH':handH+'px',
      '--handLeft':handLeft+'px','--handRight':handRight+'px','--pad':pad+'px',
      '--myW':ownW+'px','--myH':ownH+'px','--free':Math.max(zoneTop-middle,0)+'px'}
  })
  const full=ref(false)
  function checkScreen(){full.value=!!document.fullscreenElement}
  let obs:ResizeObserver|undefined
  onMounted(()=>{
    obs=new ResizeObserver(([e])=>{w.value=e.contentRect.width;h.value=e.contentRect.height})
    obs.observe(board.value!)
    document.addEventListener('fullscreenchange',checkScreen);checkScreen()
  })
  const started=ref(Date.now())
  const elapsed=computed(()=>{
    const n=Math.max(0,Math.floor((clock.value+delta.value-(p.s.pausedMs??0)-(p.v.started??started.value))/1000))
    return [Math.floor(n/60),n%60].map(x=>String(x).padStart(2,'0')).join(':')
  })
  const counts=computed(()=>{
    const list=p.v.nation?p.v.ps.map(u=>u.role):roles(p.v.ps.length)
    return [...new Set(list)].map(name=>({name,count:list.filter(x=>x===name).length}))
  })
  const sort=ref(false)
  const fast=ref(false)
  function sortHand(list:number[]){
    if(!sort.value)return list
    const order=Object.keys(catalog)
    return [...list].sort((a,b)=>order.indexOf(card(a))-order.indexOf(card(b))||a-b)
  }
  const deltaHp=ref<number[]>([])
  const movement=ref<TableEvent>()
  const judgement=ref<TableEvent>()
  const judging=ref<TableEvent[]>([])
  let timer=0,arrow=0
  function showNext(){
    judgement.value=judging.value.shift()
    if(judgement.value)timer=window.setTimeout(showNext,fast.value?450:1900)
  }
  function clearResult(){clearTimeout(timer);judging.value=[];judgement.value=undefined}
  watch(()=>p.v.ps.map(u=>u.hp),(hp,old)=>{
    if(hp.some((x,i)=>x!==old[i]))deltaHp.value=hp.map((x,i)=>x-old[i])
    else deltaHp.value=[]
  })
  watch(()=>p.v.events.at(-1)?.seq,(seq,old)=>{
    if(!seq||old&&seq<old){clearResult();movement.value=undefined;return}
    const news=p.v.events.filter(e=>e.seq>(old??0))
    judging.value.push(...news.filter(e=>e.judge))
    if(!judgement.value&&judging.value.length)showNext()
    const shot=news.filter(e=>e.targets.length&&!e.judge&&!e.fxOnly).at(-1)
    if(shot){
      clearTimeout(arrow);movement.value=shot
      arrow=window.setTimeout(()=>movement.value=undefined,fast.value?280:680)
    }
  })
  const trail=computed(()=>{
    const v=p.v
    if(v.window||judgement.value||v.winner)return []
    const list=v.events.filter(e=>!e.judge&&!e.fxOnly)
    const i=list.map(e=>!e.name.startsWith('打出')&&!e.name.startsWith('代出')&&!['无懈可击','鬼才','展示'].includes(e.name)).lastIndexOf(true)
    return list.slice(Math.max(0,i,list.length-3))
  })
  const paths=computed(()=>{
    const {seats}=layout.value
    const by=targets.value.length?p.v.me:movement.value?.by
    if(by===undefined)return []
    const ts=targets.value.length?targets.value:movement.value?.targets??[]
    const linked=targets.value.length?double()&&ts.length===2:movement.value?.name==='借刀杀人'
    return ts.map((t,j)=>({from:linked&&j?ts[0]:by,to:t})).filter(o=>o.from!==o.to).map(o=>arc(seats[o.from],seats[o.to]))
  })
  const windowInfo=computed(()=>{
    const e=judgement.value
    if(e?.judge)return {name:e.name,by:e.by,cid:e.cid,target:e.by,result:e.judge.result,outcome:e.judge.outcome,kind:'judged',negated:false}
    const j=p.v.window
    if(!j)return null
    return {...j,result:j.judging,outcome:'',kind:j.kind==='result'?'changing':catalog[j.name]?.type==='延时锦囊'?'delay':'counter'}
  })
  const pending=computed(()=>!!p.v.window&&(!judgement.value||windowInfo.value?.kind!=='judged'))
  const inlay=computed(()=>windowInfo.value?.kind!=='counter'&&!!windowInfo.value)
  const responseFace=computed(()=>{
    const v=p.v,w=windowInfo.value
    return w?.kind==='counter'&&v.events.at(-1)?.name==='无懈可击'?v.events.at(-1):null
  })
  const remaining=computed(()=>Math.max(0,p.s.deadline-clock.value-delta.value))
  const limit=computed(()=>p.s.people[p.v.actor]?.bot?(p.v.harvest?.choosing?1300:520):['play','discard','reorder'].includes(p.v.stage)?40000:15000)
  const progress=computed(()=>Math.min(100,100*remaining.value/limit.value)+'%')
  onUnmounted(()=>{obs?.disconnect();clearTimeout(timer);clearTimeout(arrow);document.removeEventListener('fullscreenchange',checkScreen)})
  return {board,w,h,vars,layout,full,elapsed,counts,sort,sortHand,fast,deltaHp,paths,trail,windowInfo,clearResult,pending,inlay,responseFace,progress}
}
