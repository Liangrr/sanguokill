<script setup lang="ts">
import {preferencesStore} from './browserStorage'
import {forecast as damageHint,targetReason,skillState} from './combatInfo'
import SkillBanner from './SkillBanner.vue'
import LiveBackground from './LiveBackground.vue'
import {motionAction,moving,toggleMotion} from './backgroundMotion'
import {computed,ref,watch,onUnmounted} from 'vue'
import {Play,Pause,History,ArrowDownUp,BookOpen,LogOut,Plus,X,Maximize,Minimize,HelpCircle,ChevronsRight,Clock,Undo2} from 'lucide-vue-next'
import {catalog,officers as heroes} from '../shared/book.ts'
import {card,face,pack,delayed,roleGoal,slash} from '../shared/classic.ts'
import type {Choice,ClassicView} from '../shared/classic.ts'
import type {Snap} from '../shared/room.ts'
import {act,modal,offline,busy,delta,leave,toast} from './session'
import {battleSound,voice,toggleSound,toggleVoice,unlock,audioFor} from './battleAudio'
import MatchStats from './MatchStats.vue'
import PaperCard from './PaperCard.vue'
import BattleLog from './BattleLog.vue'
import ChatButton from './ChatButton.vue'
import ChatBubbles from './ChatBubbles.vue'
import CardFX from './CardFX.vue'
import Harvest from './Harvest.vue'
import TakeCard from './TakeCard.vue'
import Officer from './Officer.vue'
import {useTable} from './useTable'
import {boxStyle,numeral} from './table-layout'
import './table.css'
const p=defineProps<{v:ClassicView,s:Snap}>()
const my=computed(()=>p.v.ps[p.v.me])
const who=(i:number)=>heroes[p.v.ps[i].hero].name
const title=(i:number)=>who(i)+(p.v.ps[i].second!=null?' · '+heroes[p.v.ps[i].second!].name:'')
const myTurn=computed(()=>p.v.actor===p.v.me)
const play=computed(()=>p.v.stage==='play')
const goal=computed(()=>roleGoal[my.value.role]||'击败其他势力')
const clock=ref(Date.now()),time=setInterval(()=>clock.value=Date.now(),200)
onUnmounted(()=>clearInterval(time))
const seconds=computed(()=>Math.max(0,Math.ceil((p.s.deadline-clock.value-delta.value)/1000)))
const selected=ref(''),ids=ref<number[]>([]),ts=ref<number[]>([]),peek=ref(-1),inspect=ref(-1)
const selectedOpt=computed(()=>p.v.opts.find(o=>o.id===selected.value))
const inspectUnit=computed(()=>p.v.ps[inspect.value])
const specials=computed(()=>p.v.opts.filter(o=>o.fixed==null&&!['end','pass','skipRound'].includes(o.id)&&!o.zone))
const spokes=computed(()=>p.v.ps.map((_,i)=>(p.v.me+i+1)%p.v.ps.length).slice(0,-1))
const playerSkills=computed(()=>[...heroes[my.value.hero].skills,...(my.value.second!=null?heroes[my.value.second].skills:[])])
const inactive=computed(()=>playerSkills.value.filter(([s])=>!specials.value.some(o=>o.label.startsWith(s.split('（')[0]))))
const skipRound=computed(()=>p.v.opts.some(o=>o.id==='skipRound'))
const canPass=computed(()=>p.v.opts.find(o=>o.id==='pass'||o.id==='end'))
const altCards=computed(()=>p.v.harvest?.choosing?[]:selectedOpt.value?.ids.filter(i=>!p.v.hand.includes(i))??[])
const {board,w,h,vars,layout,full,elapsed,counts,sort,sortHand,fast,deltaHp,paths,trail,windowInfo:windowState,clearResult,pending,inlay,responseFace,progress}=useTable(p,ts,clock,delta,()=>!!selectedOpt.value?.links)
const cards=computed(()=>[...sortHand(p.v.hand),...altCards.value])
const nameTag=(e:{cid?:number,name:string})=>e.name==='重铸'?'铁索连环':/^(打出|代出)/.test(e.name)?e.name.slice(2):e.cid!=null&&e.cid>=0?card(e.cid):e.name
function flightStyle(by:number){
  const l=layout.value,r=l.seats[by]
  return {'--originX':(r.x+r.w/2-w.value/2)+'px','--originY':(r.y+r.h/2-l.middle-(l.zoneTop-l.middle-h.value*.12)/2)+'px'}
}
const headEvent=computed(()=>trail.value.at(-1))
const labelEffect=computed(()=>{
  const e=headEvent.value
  if(!e)return ''
  if(e.name==='展示')return who(e.by)+' 展示手牌'
  const value=e.cid!=null?card(e.cid):''
  if(value&&value!==nameTag(e))return who(e.by)+' 将「'+value+'」当「'+nameTag(e)+'」打出'
  return e.name==='重铸'?who(e.by)+' · 重铸':!catalog[e.name]&&!value?who(e.by)+' · '+e.name:''
})
const pieces=computed(()=>p.v.ps.length>9)
const cardDetail=ref(-1)
let holdTimer=0,held=false
function stopHold(){clearTimeout(holdTimer)}
function beginHold(c:number,e:PointerEvent){
  if(!e.isPrimary||e.button!==0)return
  held=false;stopHold()
  holdTimer=window.setTimeout(()=>{held=true;cardDetail.value=c},480)
}
function tapCard(c:number){
  if(held){held=false;return}
  selectCard(c)
}
window.addEventListener('pointerdown',unlock)
onUnmounted(()=>{stopHold();window.removeEventListener('pointerdown',unlock)})
watch(()=>p.v.events.at(-1)?.seq,(seq,old)=>{
  if(seq&&seq>(old??0))audioFor(p.v.events.filter(e=>e.seq>(old??0)))
})
watch(()=>p.s.key,()=>{cardDetail.value=-1;stopHold()})
const menu=ref(false),marks=ref<Record<number,string>>({})
watch(menu,open=>{if(open)window.speechSynthesis?.getVoices()})

const handEl=ref<HTMLElement>()
watch(()=>selectedOpt.value?.id,()=>{
  if(altCards.value.length&&handEl.value)handEl.value.scrollLeft=handEl.value.scrollWidth
},{flush:'post'})
const labelFor=(i:number)=>p.v.ps[i].role||marks.value[i]||'身份未知'
function clear(){pick(play.value?undefined:specials.value[0]);clearResult()}
function openModal(name:string){menu.value=false;inspect.value=-1;modal.value=name}
async function fullscreen(){
  try{if(full.value)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
  catch{toast('当前浏览器不支持全屏，请使用横屏模式')}
}
const allowFull=!!document.fullscreenEnabled
watch(()=>p.v.started,()=>{marks.value={};inspect.value=-1;clearResult()})
watch(()=>p.s.key,()=>{if(p.s.code&&myTurn.value)menu.value=false})
const locked=computed(()=>offline.value||busy.value)
const stageTitle=computed(()=>p.v.winner?'终局':myTurn.value?(play.value?'出牌阶段':p.v.stage==='discard'?'弃牌阶段':'请响应'):who(p.v.actor)+(p.v.turn===p.v.actor?' · '+p.v.phase:' 响应'))
const myRole=computed(()=>my.value.role+(p.v.nation?'势力':''))
function keyListener(e:KeyboardEvent){
  if(e.key==='Escape'){if(cardDetail.value>=0)cardDetail.value=-1;else if(inspect.value>=0)inspect.value=-1;else if(menu.value)menu.value=false;else if(!modal.value)clear()}
}
window.addEventListener('keydown',keyListener)
onUnmounted(()=>window.removeEventListener('keydown',keyListener))
const privateMark=(role:string)=>{marks.value[inspect.value]=role;inspect.value=-1}
const delayName=(id:number)=>delayed(inspectUnit.value,id)
const shortTip=computed(()=>tip.value)
const cardWidth=computed(()=>{
 const l=layout.value,span=w.value-l.handLeft-l.handRight
 const max=l.handH*.74
 return Math.max(Math.min(l.upright?(pieces.value?52:45):57,max),Math.min(max,(span-6)/Math.max(1,cards.value.length)-3))
})
function holdChoice(o:Choice){pick(selected.value===o.id&&play.value?undefined:o)}


const confirmed=computed(()=>{
  const o=selectedOpt.value
  return !!o&&(!o.byCard||o.byCard[ids.value[0]]?.includes(ts.value[0]))&&ids.value.length>=o.min&&ids.value.length<=o.max&&ts.value.length>=o.lo&&ts.value.length<=o.hi
})
function pick(o?:Choice){
  selected.value=o?.id??'';ids.value=[];ts.value=[];peek.value=o?.fixed??-1
  if(o){
    if(!p.v.harvest?.choosing&&o.min>0&&o.min===o.ids.length)ids.value=[...o.ids]
    if(o.lo===1&&o.hi===1&&o.targets.length===1)ts.value=[o.targets[0]]
  }
}
watch(()=>p.s.key,()=>{
  pick(!play.value?specials.value[0]:undefined)
  if(myTurn.value&&p.s.code){inspect.value=-1;if(modal.value!=='leave')modal.value=''}
},{immediate:true})
function cardOption(c:number){return p.v.opts.find(o=>o.fixed===c)}
function toggle(arr:number[],i:number,cap:number){
  if(arr.includes(i))arr.splice(arr.indexOf(i),1)
  else {if(arr.length>=cap)arr.shift();arr.push(i)}
}
function selectCard(c:number){
  clearResult()
  const o=selectedOpt.value
  if(o&&o.max>0&&o.ids.includes(c)){if(o.max===1)ids.value=[c];else toggle(ids.value,c,o.max);if(o.byCard)ts.value=ts.value.filter(i=>o.byCard![c]?.includes(i));peek.value=c;return}
  if(play.value){
    const next=cardOption(c)
    pick(o?.fixed===c?undefined:next)
    if(!next)peek.value=c
  }else peek.value=c
}
function eligible(i:number){
  const o=selectedOpt.value
  if(!o?.targets.includes(i))return false
  if(o.byCard)return !!o.byCard[ids.value[0]]?.includes(i)
  return !o.links||ts.value.includes(i)||(ts.value.length?o.links[ts.value[0]]?.includes(i):!!o.links[i])
}
function aim(i:number){
  const o=selectedOpt.value
  if(o?.lo&&!eligible(i)){toast(targetReason(p.v,o,i,ids.value,ts.value));return}
  if(!o||!eligible(i)){inspect.value=i;return}
  if(o.links&&ts.value[0]===i){ts.value=[];return}
  if(o.links&&ts.value.length===2){
    const previous=ts.value.pop()
    if(previous===i)return
  }
  if(o.hi===1)ts.value=ts.value[0]===i&&o.targets.length>1?[]:[i]
  else toggle(ts.value,i,o.hi)
}
function forecast(i:number,n:string,c?:number){return damageHint(p.v,i,n,ids.value,c)}
const tip=computed(()=>{
  const v=p.v,o=selectedOpt.value
  if(!myTurn.value)return my.value.dead?'你已阵亡，可继续观战。':'等待 '+who(v.actor)+(v.turn===v.actor?' 行动':' 响应')
  if(!play.value){
    const hint=o?.min&&o.ids.length>1?' · 已选 '+ids.value.length+' 张':''
    return v.prompt+hint
  }
  if(o?.links)return !ts.value.length?'借刀杀人 · 先选有武器的角色':ts.value.length===1?'再选 '+who(ts.value[0])+' 能攻击的目标':'令 '+who(ts.value[0])+' 对 '+who(ts.value[1])+' 使用杀，否则交出武器'
  const forced=o&&v.forcedTarget!=null&&o.targets.includes(v.forcedTarget)&&
    (slash(o.label)||['武圣','龙胆','激将','朱雀羽扇','丈八蛇矛','龙怒','伪溃','武神','龙魂'].includes(o.label.split(' · ')[0]))
  if(forced&&(!ts.value.length||o.id==='激将'))return '同疾 · 此杀只能指定 '+who(v.forcedTarget!)
  if(o&&ts.value.length){
    const n=o.label.split(' · ')[0]
    if(slash(n)||['武圣','武神','龙胆','朱雀羽扇','丈八蛇矛','龙怒','龙魂'].includes(n)){
      const name=['朱雀羽扇','龙怒','龙魂'].includes(n)?'火杀':slash(n)?n:'杀'
      if(ids.value.length<o.min)return n+' · 请再选 '+(o.min-ids.value.length)+' 张牌，再预估伤害'
      const cap=Math.min(o.hi,o.targets.length)
      const prefix=forced?'同疾 · ':cap>1?'目标 '+ts.value.length+'/'+cap+' · ':''
      const colorCard=o.id==='龙怒'?-1:o.fixed??(o.max===1?ids.value[0]:undefined)
      return prefix+ts.value.map(i=>forecast(i,name,colorCard)).join('，')+'（命中时）'
    }
  }
  if(o&&o.hi>1&&!ts.value.length&&o.targets.length>1&&(slash(o.label)||['龙胆','武圣','武神','丈八蛇矛','龙魂'].includes(o.label.split(' · ')[0])))
    return o.label+' · 可指定 1 至 '+Math.min(o.hi,o.targets.length)+' 名目标'
  if(o&&o.fixed==null){
    if(o.id==='重铸')return '重铸 · 弃置一张铁索连环，摸一张牌，不指定目标'
    const detail=playerSkills.value.find(([name])=>name.split('（')[0]===o.label.split(' · ')[0])?.[1]??catalog[o.label]?.text
    return o.label+' · '+(detail||'选择目标')
  }
  if(peek.value>=0){
    const n=card(peek.value)
    if(n==='火攻'&&o){
      if(ts.value.length)return '火攻 · '+(ts.value[0]===v.me?'已选自己':'已选 '+who(ts.value[0]))+'，点火后'+forecast(ts.value[0],'火攻')
      return o.targets.includes(v.me)?'火攻 · 点自己的武将或其他有手牌的武将':'火攻 · 选择有手牌的对手，火攻自己需另有手牌'
    }
    if(n==='铁索连环'&&o){
      if(!ts.value.length)return '铁索连环 · 点选一至两名武将，可选自己，或单独重铸'
      return '铁索连环 · '+ts.value.map(i=>(i===v.me?'自己':who(i))+(v.ps[i].linked?'解除连环':'横置')).join('、')
    }
    if(!o&&n==='借刀杀人')return '借刀杀人 · 场上还没有能出杀的持武器角色'
    if(!o&&slash(n)&&v.attacks)return '本回合已使用过杀'
    if(o&&slash(n))return n+' · 选择攻击范围内的武将。对方可出闪，否则受到 '+(1+Number(v.drunk)+Number(v.naked))+' 点伤害。'
    return (!o?'当前不可用 · ':'')+n+' · '+catalog[n].text
  }
  return v.attacks?'本回合已用杀，继续出牌或结束回合':'请选择手牌或武将技能'
})
const submitTitle=computed(()=>{
  const o=selectedOpt.value
  if(!o)return '出牌'
  if(ids.value.length<o.min)return '选牌 '+ids.value.length+'/'+o.min
  if(ts.value.length<o.lo)return o.links?(ts.value.length?'选受击者':'选持刀者'):'选目标 '+ts.value.length+'/'+o.lo
  if(o.fixed!=null)return '打出'+o.label
  return o.label+(o.max>1?' · '+ids.value.length:'')
})
const savedCounter=preferencesStore.getItem('counterMode')
const counterMode=ref(savedCounter==='skip'||savedCounter==='self'?savedCounter:'ask')
watch(counterMode,m=>preferencesStore.setItem('counterMode',m))
watch([()=>p.s.key,counterMode,locked],(_,__,cleanup)=>{
  if(locked.value||p.v.stage!=='trick'||!skipRound.value)return
  const shouldPass=counterMode.value==='skip'||counterMode.value==='self'&&p.v.window?.target!==p.v.me
  if(!shouldPass)return
  const timer=window.setTimeout(()=>respond('pass'),280)
  cleanup(()=>clearTimeout(timer))
},{immediate:true})
function respond(id:string){
  if(locked.value||!p.v.opts.some(o=>o.id===id))return
  clearResult()
  act('classic',{action:{id}})
}
function send(skip=false){
  const o=skip?canPass.value:selectedOpt.value
  if(!o||(!skip&&!confirmed.value))return
  clearResult()
  act('classic',{action:{id:o.id,targets:skip?[]:ts.value,ids:skip?[]:ids.value}})
}
</script>
<template>
<main ref="board" class="classicBoard" :class="{upright:layout.upright,bigTable:pieces,fast,awaiting:!!windowState,choosing:!!selectedOpt?.lo}" :style="vars">
  <SkillBanner :v="v" :fast="fast"/>
  <div class="warTable" aria-hidden="true">
    <LiveBackground v-if="moving" night :quiet="fast || menu || !!modal || !!windowState || !!v.taking"/>
  </div>
  <CardFX :events="v.events" :match="v.started" :seats="layout.seats" :alive="v.ps.map(u=>!u.dead)" :width="w" :height="h" :fast="fast"/>
  <aside class="tableLegend">
    <button aria-label="玩法说明" @click="openModal('guide')" class="helpToken">?</button>
    <div>
      <div class="roleList"><span v-for="r of counts" :key="r.name"><b :data-role="r.name">{{r.name[0]}}</b>×{{r.count}}</span></div>
      <small>{{goal}}</small>
    </div>
  </aside>
  <div class="tableClock">
    <div><b>{{elapsed}}</b> 第 {{v.round}} 轮 <span v-if="s.code" class="roomCode">{{s.code}}</span></div>
    <button class="drawPile" title="剩余牌数 · 打开玩法说明" @click="openModal('guide')">{{v.remaining}}</button>
    <button class="menuKey" aria-label="对局菜单" @click="menu=true"><Plus/></button>
  </div>
  <svg v-if="paths.length" class="arrows" :viewBox="'0 0 '+w+' '+h" aria-hidden="true">
    <defs><marker id="point" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 L 2 5 Z" fill="#ffda68"/></marker></defs>
    <path v-for="path in paths" :key="path" :d="path" pathLength="1" marker-end="url(#point)"/>
  </svg>
  <div v-for="i in spokes" :key="i" :style="boxStyle(layout.seats[i])" class="seatBox" :class="{active:i===v.actor,onTurn:i===v.turn,eligible:eligible(i),marked:ts.includes(i),fallen:v.ps[i].dead}">
    <button class="seat" :aria-label="'选择'+who(i)" :title="title(i)+' · '+labelFor(i)" @click="aim(i)">
      <Officer :u="v.ps[i]" :mark="marks[i]" :selection="ts.indexOf(i)+1" :show-dist="!!selectedOpt?.lo" :diff="deltaHp[i]" :move-key="s.key"/>
    </button>
    <button class="seatInfo" :aria-label="'查看'+who(i)" @click="inspect=i"></button>
    <span class="seatNo">{{numeral(i+1)}}</span>
  </div>
  <section class="seatBox localSeat" :style="boxStyle(layout.seats[v.me])" :class="{active:myTurn,eligible:eligible(v.me),marked:ts.includes(v.me),fallen:my.dead}">
    <button class="selfInfo" :aria-pressed="eligible(v.me)?ts.includes(v.me):undefined" @click="aim(v.me)" :aria-label="eligible(v.me)?'选择自己':'查看我的武将'">
      <Officer :u="my" me :selection="ts.indexOf(v.me)+1" :diff="deltaHp[v.me]" :move-key="s.key"/>
      <b class="accessible">{{title(v.me)}}</b>
      <span v-if="eligible(v.me)" class="yourTarget">{{ts.includes(v.me)?'已选自己':'选自己'}}</span>
    </button>
    <button class="seatInfo" aria-label="我的身份和技能" @click="inspect=v.me"></button>
  </section>

  <TakeCard v-if="v.taking" :key="s.key" :take="v.taking" :v="v" :locked="locked" :timed="!!s.deadline" :seconds="seconds" @submit="respond"/>
  <Harvest v-else-if="v.harvest&&!v.winner" :v="v" :pool="v.harvest" :size="[w,h]" :progress="progress" :seconds="seconds" :locked="locked" :timed="!!s.deadline" :bot="s.people[v.actor].bot" :selected="ids[0]" @select="selectCard" @take="send()"/>
  <div v-else-if="!v.winner" class="playSpace">
    <div v-if="v.inspected" class="inspected"><b>攻心 · {{who(v.focus)}}的手牌</b><span v-for="id of v.inspected" :key="id" :class="{heart:pack[id].suit==='♥'}">{{face(id)}} {{card(id)}}</span></div>
    <div v-else-if="v.rescue!=null" class="distress" role="status">{{who(v.rescue)}} 濒死　还需 {{1-v.ps[v.rescue].hp}} 点回复 · 等待{{who(v.actor)}}救援</div>
    <div v-else-if="windowState" class="midVeil" :class="{judged:!pending}" :key="windowState.kind+'-'+windowState.name+'-'+windowState.target" @click="!pending&&clearResult()">
      <h2>{{windowState.name}}</h2>
      <div class="contest">
        <div class="faceUp">
          <PaperCard :cid="windowState.cid" :label="windowState.name"/>
          <small>{{who(windowState.target)}}</small>
        </div>
        <strong class="ribbon">{{inlay?'判定结果':'锦囊结算'}}</strong>
        <div class="faceUp flip" v-if="windowState.result!=null" :key="windowState.result"><PaperCard :cid="windowState.result"/></div>
        <div class="faceUp" v-else-if="responseFace"><PaperCard :cid="responseFace.cid" label="无懈可击"/><small>{{who(responseFace.by)}}</small></div>
        <div v-else class="faceUp covered"><span>{{inlay?'判':'？'}}</span></div>
        <div class="judgementText">
          <template v-if="windowState.name==='乐不思蜀'"><div>♠ <b>♦</b> ♣　跳过出牌</div><div><b>♥</b>　乐不思蜀失效</div></template>
          <template v-else-if="windowState.name==='兵粮寸断'"><div>♠ <b>♦ ♥</b>　跳过摸牌</div><div>♣　兵粮寸断失效</div></template>
          <template v-else-if="windowState.name==='闪电'"><div>♠ 2～9　雷电伤害</div><div>其余　传至下家</div></template>
          <template v-else-if="inlay"><div>{{who(windowState.target)}} 判定</div><div>{{windowState.result!=null?face(windowState.result):'等待亮牌'}}</div></template>
          <template v-else><div>{{windowState.by===windowState.target?who(windowState.by)+' 对自己':who(windowState.by)+' → '+who(windowState.target)}}</div><div>{{windowState.negated?'已抵消 · 可再反制':'锦囊即将生效'}}</div></template>
        </div>
      </div>
      <div v-if="pending" class="timerRail" :class="{endless:!s.deadline}"><i :style="{width:s.deadline?progress:'100%'}"/></div>
      <div class="verdict" aria-live="polite">{{windowState.outcome||(windowState.kind==='changing'?myTurn?'是否发动鬼才改判？':'等待鬼才改判':myTurn?'是否打出无懈可击？':'请等待无懈可击')}}<span v-if="pending&&s.code&&s.deadline&&!s.people[v.actor].bot"> · {{seconds}}s</span></div>
    </div>
    <div v-else-if="trail.length" class="playedRow">
      <div v-if="labelEffect" :key="'banner'+headEvent?.seq" class="battleBanner">{{labelEffect}}</div>
      <div v-for="e in trail" class="faceUp played" :style="flightStyle(e.by)" :key="e.seq">
        <PaperCard :cid="e.cid" :label="nameTag(e)"/>
        <small>{{who(e.by)}}{{e.targets.length?' → '+e.targets.map(who).join('、'):''}}</small>
      </div>
    </div>
    <div v-else class="opening" :key="v.turn">
      <span>{{title(v.turn)}} · {{v.turn===v.me?myRole:'行动中'}}</span>
      <strong>{{stageTitle}}</strong>
    </div>
  </div>
  <ChatBubbles v-if="s.code&&!v.winner" :seats="layout.seats" :width="w" :me="v.me" :upright="layout.upright"/>
  <div class="sideKeys" :class="{withChat:s.code&&!v.winner}">
    <button @click="sort=!sort" :class="{sorting:sort}" :aria-pressed="sort" aria-label="切换自动排序"><ArrowDownUp/>{{sort?'已排序':'排序'}}</button>
    <button @click="openModal('log')" class="cReport" aria-label="战报"><History/>记录</button>
    <ChatButton v-if="s.code&&!v.winner"/>
    <button class="back" :aria-label="s.code?'离开房间':'退出演练'" @click="openModal('leave')"><LogOut/></button>
  </div>
  <section class="commandZone" v-if="!v.winner">
    <div class="selfRow">
      <div class="effects" v-if="inactive.length"><button v-for="[sk] in inactive" :key="sk" @click="inspect=v.me">{{sk.split('（')[0]}}<small v-if="skillState(v,v.me,sk.split('（')[0])">{{skillState(v,v.me,sk.split('（')[0])}}</small></button></div>
      <div class="verbs" v-if="specials.length&&play">
        <button v-for="o in specials" :key="o.id" :class="{chosen:selected===o.id}" @click="holdChoice(o)">{{o.label}}</button>
      </div>
      <div class="myName">{{s.people[v.me].name}}</div>
      <div class="handLimit"><span v-if="counterMode!=='ask'" class="prefTag">{{counterMode==='self'?'无懈仅自己':'跳过无懈'}} </span>{{my.count}}<small> / {{v.handLimit??Math.max(0,my.hp)}}</small><span v-if="my.linked"> 连</span><span v-if="v.drunk&&v.turn===v.me"> 酒</span></div>
    </div>
    <div ref="handEl" class="classicHand" :style="{'--faceW':cardWidth+'px'}">
      <button v-for="c in cards" :key="c" class="playCard" :class="{raised:ids.includes(c)||selectedOpt?.fixed===c,lit:selectedOpt?.ids.includes(c),otherZone:altCards.includes(c),muted:!cardOption(c)&&!selectedOpt?.ids.includes(c)}" :aria-label="card(c)" :title="catalog[card(c)].text" @pointerdown="beginHold(c,$event)" @pointerup="stopHold" @pointercancel="stopHold" @pointerleave="stopHold" @contextmenu.prevent="cardDetail=c" @click="tapCard(c)">
        <PaperCard :cid="c" :number="(selectedOpt?.max??0)>1?ids.indexOf(c)+1:0"/>
        <em v-if="v.counterSkipped&&card(c)==='无懈可击'" class="counterMuted" title="下一轮自动恢复无懈询问">本轮跳过</em>
        <em v-if="altCards.includes(c)" class="sourceLabel">{{my.gear.includes(c)?'装备':'可选'}}</em>
      </button>
      <span v-if="!cards.length" class="outOfCards">暂无手牌</span>
    </div>
    <div v-if="!v.harvest?.choosing&&!v.taking" class="orders" :class="{needsAnswer:myTurn&&!play}">
      <div class="verbs answers" v-if="!play&&specials.length>1">
        <button v-for="o in specials" :key="o.id" :class="{chosen:selected===o.id}" @click="pick(o)">{{o.label}}</button>
      </div>
      <div v-if="!pending&&(!v.harvest||myTurn)" class="cTip" aria-live="polite">
        <span v-if="!myTurn&&!windowState">{{v.log.at(-1)}}　</span>
        <b v-if="!windowState&&!play&&myTurn">{{stageTitle}}　</b>{{shortTip}}
        <b class="timeRemain" v-if="s.code&&s.deadline&&!s.people[v.actor].bot"><Clock/>{{seconds}}s</b>
      </div>
      <div class="cActions" v-if="myTurn" :class="{counterActions:skipRound}">
        <button v-if="play&&(selectedOpt||peek>=0)" class="cancelPick" aria-label="取消选择" @click="clear"><Undo2/>取消</button>
        <button class="cUse" :disabled="locked||!confirmed" @click="send(false)">{{submitTitle}}</button>
        <button v-if="canPass" class="cPass" :disabled="locked" @click="send(true)">{{canPass.label}}</button>
        <button v-if="skipRound" class="cSkipRound" :disabled="locked" title="本轮不再询问无懈可击，下一轮恢复" @click="respond('skipRound')">本轮跳过</button>
      </div>
      <div v-if="myTurn&&s.deadline&&!windowState" class="timerRail"><i :style="{width:progress}"/></div>
    </div>
  </section>
  <section v-else class="endPanel">
    <h2>{{v.winner==='和局'?'和局':v.winner+'获胜'}}</h2>
    <p class="ownScore">伤害 {{my.score?.damage??0}}　击杀 {{my.score?.kills??0}}　治疗 {{my.score?.healing??0}}</p>
    <p>{{myRole}} · {{goal}}</p><p>存活 · {{v.ps.flatMap((u,i)=>u.dead?[]:[who(i)]).join("、")}}</p><div class="cActions">
      <button class="cPass" @click="openModal('log')">统计与战报</button>
      <ChatButton v-if="s.code"/>
      <button v-if="s.me===s.host" class="cUse" @click="act('again')">{{s.code?'返回房间':'再来一局'}}</button>
      <button v-else class="cUse" @click="leave">离开房间</button>
    </div>
  </section>
</main>
<div class="veil tableDialog" v-if="cardDetail>=0" @click="cardDetail=-1">
  <section class="panel modal heldCard" role="dialog" aria-label="卡牌详情">
    <button class="close" aria-label="关闭"><X/></button>
    <div class="faceUp"><PaperCard :cid="cardDetail"/></div>
    <p>{{face(cardDetail)}} · {{catalog[card(cardDetail)].type}}</p>
    <p>{{catalog[card(cardDetail)].text}}</p>
    <small>点击关闭 · 保留当前选择</small>
  </section>
</div>
<div class="veil tableDialog" v-else-if="menu||modal==='log'||inspectUnit" @click.self="inspect=-1;modal='';menu=false">
  <section class="panel modal" role="dialog">
    <button class="close" aria-label="关闭" @click="inspect=-1;modal='';menu=false"><X/></button>
    <template v-if="menu">
      <h2>对局菜单</h2>
      <p class="matchInfo">{{s.code?'房间 '+s.code:'单人演练'}}　{{v.ps.length}} 人　·　{{myRole}}</p>
      <label class="counterPref">无懈可击
        <select v-model="counterMode" aria-label="无懈可击响应">
          <option value="ask">每次询问</option><option value="self">仅保护自己</option><option value="skip">自动跳过</option>
        </select>
      </label>
      <div class="menuOptions">
        <button @click="openModal('heroes')"><BookOpen/>武将图鉴</button><button @click="openModal('guide')"><HelpCircle/>玩法说明</button>
        <button @click="openModal('log')"><History/>对局战报</button><button @click="fast=!fast"><ChevronsRight/>{{fast?'正常动效':'快速动效'}}</button>
        <button :aria-label="motionAction" @click="toggleMotion"><Pause v-if="moving"/><Play v-else/>{{motionAction}}</button>
        <button @click="toggleSound" :aria-pressed="battleSound">战斗音效 · {{battleSound?'开':'关'}}</button>
        <button @click="toggleVoice()||toast('未找到本机普通话语音，请检查浏览器语言支持')" :aria-pressed="voice">技能语音 · {{voice?'开':'关'}}</button>
        <button v-if="allowFull" @click="fullscreen"><Minimize v-if="full"/><Maximize v-else/>{{full?'退出全屏':'进入全屏'}}</button>
        <button @click="openModal('leave')"><LogOut/>{{s.code?'离开房间':'退出演练'}}</button>
      </div>
    </template>
    <template v-else-if="inspectUnit">
      <h2>{{title(inspect)}}</h2>
      <p>{{s.people[inspect].name}}{{s.people[inspect].online?'':' · 离线托管'}} · {{labelFor(inspect)}} · {{inspectUnit.hp}} / {{inspectUnit.max}} 体力 · 范围 {{inspectUnit.range}}{{!inspectUnit.dead&&v.me!==inspect?' · 距离 '+inspectUnit.dist:''}}</p>
      <p v-if="inspectUnit.flipped">背面朝上 · 跳过下一回合</p>
      <p v-if="inspectUnit.marks"><span v-for="(value,key) in inspectUnit.marks" :key="key">{{key}}{{['大雾','狂风'].includes(key)?'':value}}　</span></p>
      <div v-if="!inspectUnit.role" class="guessing">
        <small>身份推测 · 仅自己可见</small>
        <button v-for="r in ['忠臣','反贼','内奸','']" :key="r" @click="privateMark(r)">{{r||'清除'}}</button>
      </div>
      <div v-for="h of [inspectUnit.hero,inspectUnit.second]" :key="h">
        <template v-if="h!=null"><b>{{heroes[h].team}} · {{heroes[h].name}}</b><p v-for="[name,txt] of heroes[h].skills" :key="name">{{name}} <b class="abilityState">{{skillState(v,inspect,name.split('（')[0])}}</b>　{{txt}}</p></template>
      </div>
      <p v-for="c in inspectUnit.gear" :key="c">{{card(c)}}　{{catalog[card(c)].text}}</p>
      <p v-for="c in inspectUnit.delay" :key="c">判定区 · {{delayName(c)}}</p>
    </template>
    <template v-else>
      <MatchStats v-if="v.winner" :rows="v.ps.map((u,i)=>({hero:title(i),role:u.role,damage:u.score?.damage??0,kills:u.score?.kills??0,healing:u.score?.healing??0}))"/>
      <BattleLog :archived="!!v.winner" :lines="v.log" :remaining="v.remaining" :discarded="v.discarded"/>
    </template>
  </section>
</div>
</template>
