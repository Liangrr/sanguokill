<script setup lang="ts">
import {preferencesStore} from './browserStorage'
import {nickname as cleanName} from '../shared/chat'
import LiveBackground from './LiveBackground.vue'
import RoomChat from './RoomChat.vue'
import ChatButton from './ChatButton.vue'
import Observer from './Observer.vue'
import {observing,createPass,joinPass,chat} from './session'
import {motionAction,moving,toggleMotion} from './backgroundMotion'
import {computed,onMounted,onUnmounted,ref,watch} from 'vue'
import {RotateCcw,ChevronRight,Play,Pause,BookOpen,ScrollText,PencilLine,UsersRound,Minus,Plus,Swords,DoorOpen,X,ChevronLeft,Check,Copy,Share2,UserRoundPlus,CircleHelp,Shuffle} from 'lucide-vue-next'
import {levels,difficulty,kick,act,account,loadAccount,variant,general,avatar,busy,code,enter,stepAway,leave,message,modal,name,offline,practice,restore,size,snap as s,toast,allowHeroPick} from './session'
import PresetPanel from './PresetPanel.vue'
import HeroPickSwitch from './HeroPickSwitch.vue'
import HeroDraft from './HeroDraft.vue'
import RosterPicker from './RosterPicker.vue'
import {poolName,standardPool,poolError,candidates} from '../shared/pool'
import type {HeroPool} from '../shared/pool'
import {fixedPractice,roster,applyPool} from './session'
import GeneralFace from './GeneralFace.vue'
import Classic from './Classic.vue'
import PlayerHistory from './PlayerHistory.vue'
import ClassicBook from './ClassicBook.vue'
import {officers as heroes,heroIds} from '../shared/book.ts'
import {lineup} from '../shared/classic.ts'
import './classic.css'
const nation=computed(()=>(s.value?.variant??variant.value)==='nation')
function handOver(i:number){
  const seat=s.value?.people[i]
  if(seat&&window.confirm('确认将房主转交给 '+seat.name+'？其他玩家需要重新准备。'))void act('transfer',{seat:i})
}
const firstSeat=ref(-1),secondSeat=ref(-1),removeSeat=ref(-1)
watch([()=>s.value?.key,modal],()=>{firstSeat.value=secondSeat.value=removeSeat.value=-1})
const classicTitle=computed(()=>nation.value?'国战':capacity.value===2?'单挑':capacity.value===3?'斗地主':'身份局')
const arrangement=computed(()=>nation.value?'双将国战 · 同势力组队':lineup(capacity.value))
watch(size,n=>{if(nation.value&&(n<4||n>8))variant.value='classic'})
const customAvatar=ref(avatar.value!==0||preferencesStore.getItem('customAvatar')==='1')
const nickname=ref(''),image=ref(0)
const capacity=computed(()=>s.value?.size??size.value)
const confirmExit=ref(false)
const canStepAway=computed(()=>s.value?.code&&(s.value.phase==='classic'||s.value.phase==='draft'))
const companions=computed(()=>s.value?.people.filter((p,i)=>i!==s.value?.me&&!p.bot)??[])
const resumeRooms=computed(()=>account.value?.rooms.filter(r=>!r.online&&['draft','classic'].includes(r.phase))??[])
function roomStatus(r:{paused:boolean,phase:string}){
  return r.paused?'已暂停':r.phase==='draft'?'选将中':'托管中'
}
function refreshRooms(){
  if(!document.hidden&&!s.value&&!observing.value&&!modal.value&&!busy.value&&!offline.value)void loadAccount()
}
const titles:Record<string,string>={resume:'选择对局',pool:'武将池',manage:'管理房间',record:'我的战绩',guide:'行军指南',heroes:'武将图鉴',profile:'我的名帖',join:'加入房间',leave:'离开对局',count:'对局人数',invite:'邀请好友'}
const isHost=computed(()=>s.value?.me===s.value?.host)
const base=ref(location.origin),qr=ref(''),myOrigin=location.origin
const inviteUrl=computed(()=>base.value+'/?room='+s.value?.code)
const currentPool=computed(()=>s.value?s.value.roster??standardPool():roster.value)
const poolTitle=computed(()=>poolName(currentPool.value))
const practiceLabel=computed(()=>{
  if(nation.value)return '国战双将'
  if(size.value>=4&&!fixedPractice.value)return roster.value.free?'全池自选':candidates(roster.value,size.value).length>=5?'五选一':'开局选将'
  return heroes[general.value]?.name
})
function savePool(pool:HeroPool,manual:boolean){
  if(!s.value){allowHeroPick.value=manual;applyPool(pool);modal.value='';return}
  if(isHost.value&&s.value.phase==='lobby'){
    if(s.value.allowHeroPick===manual&&JSON.stringify(currentPool.value)===JSON.stringify(pool))modal.value=''
    else void act('roster',{roster:pool,allowHeroPick:manual})
  }
}
const canStart=computed(()=>s.value?.people.every((p,i)=>p.online&&(p.ready||i===s.value?.host)))
const edit=()=>{nickname.value=name.value;image.value=avatar.value;modal.value='profile'}
function saveName(){
  const val=cleanName(nickname.value)
  if(!val)return toast('昵称需要 1 至 10 个字')
  name.value=val;avatar.value=image.value;customAvatar.value=true;preferencesStore.setItem('customAvatar','1');modal.value=''
}
async function copy(v:string){
  try{await navigator.clipboard.writeText(v);toast('已复制到剪贴板')}
  catch{const input=document.createElement('textarea');input.value=v;document.body.append(input);input.select();const ok=document.execCommand('copy');input.remove();toast(ok?'复制成功':'请长按房间信息复制')}
}
const hostName=location.hostname
const localHost=['127.0.0.1','localhost'].includes(hostName)
const bases=ref<string[]>([])
async function refreshAddress(){
  if(!localHost)return
  try{
    const data=await fetch('/invite-base',{cache:'no-store'}).then(r=>r.json())
    bases.value=data.addresses??[]
    if(!bases.value.includes(base.value))base.value=data.address||myOrigin
  }catch{base.value=myOrigin;bases.value=[]}
}
watch(modal,m=>{
  confirmExit.value=false
  if(m==='resume')message.value=''
  if(m==='invite')void refreshAddress()
  if(m==='record'||m==='join')void loadAccount()
})
watch([modal,inviteUrl],async ([m,url])=>{
  qr.value=''
  if(m==='invite'){
    const QR=await import('qrcode')
    const data=await QR.toDataURL(url,{width:350,margin:3})
    if(url===inviteUrl.value)qr.value=data
  }
})
const supportsShare=typeof navigator.share==='function'
async function share(){try{await navigator.share({title:'三国杀',text:'三国杀，房间号 '+s.value?.code,url:inviteUrl.value})}catch{}}
watch(modal,()=>{document.body.style.overflow=modal.value?'hidden':''})
function escapeModal(e:KeyboardEvent){if(e.key==='Escape')modal.value=''}
let refreshTimer:number
onMounted(()=>{
  window.addEventListener('keydown',escapeModal)
  window.addEventListener('online',refreshRooms)
  window.addEventListener('focus',refreshRooms)
  document.addEventListener('visibilitychange',refreshRooms)
  refreshTimer=window.setInterval(()=>{if(resumeRooms.value.length)refreshRooms()},15000)
  void refreshAddress()
  restore()
})
onUnmounted(()=>{
  window.clearInterval(refreshTimer)
  window.removeEventListener('keydown',escapeModal)
  window.removeEventListener('online',refreshRooms)
  window.removeEventListener('focus',refreshRooms)
  document.removeEventListener('visibilitychange',refreshRooms)
})
</script>
<template>
<div v-if="!s?.classic" class="scene" :class="{sub:!!s}" aria-hidden="true">
  <LiveBackground v-if="moving" :night="!!s" :quiet="!!modal"/>
</div>
<Observer v-if="observing" :board="observing"/>
<div v-else class="frame" :class="{home:!s,onTable:!!s?.classic}">
  <header v-if="!s?.classic" class="bar">
    <button v-if="!s" class="profile" @click="edit"><GeneralFace v-if="customAvatar" :id="avatar"/><i v-else class="generalFace defaultBadge"/><span>{{name}}</span><PencilLine :size="15"/></button>
    <button v-else class="back" @click="modal='leave'"><ChevronLeft :size="18"/>{{s.code?'离开房间':'退出演练'}}</button>
    <nav>
      <ChatButton v-if="s?.code&&s.phase==='draft'"/>
      <button class="motionKey" :title="motionAction" :aria-label="motionAction" @click="toggleMotion">
        <Pause v-if="moving"/><Play v-else/>
      </button>
      <button @click="modal='heroes'"><ScrollText/>武将图鉴</button>
      <button @click="modal='guide'"><BookOpen/>玩法说明</button>
    </nav>
  </header>
  <main v-if="!s" class="landing" :class="{hasGame:resumeRooms.length}">
    <div class="titleArt">
      <h1>三国杀</h1><i>自制版</i>
    </div>
    <div class="motto"><span></span>群雄并起　逐鹿中原<span></span></div>
    <div class="setup">
      <button v-if="resumeRooms.length" class="resumeGame" aria-label="继续对局" :disabled="busy||offline"
        @click="resumeRooms.length===1?enter('recover',resumeRooms[0].code,true):modal='resume'">
        <RotateCcw/><b>继续对局</b>
        <small v-if="resumeRooms.length===1">{{resumeRooms[0].code}} · {{roomStatus(resumeRooms[0])}}</small>
        <small v-else>{{resumeRooms.length}} 局待继续</small>
        <ChevronRight/>
      </button>
      <div class="setting">
        <button class="label" @click="modal='count'"><UsersRound :size="19"/>对局人数</button>
        <div class="step">
          <button aria-label="减少人数" :disabled="size<=2" @click="size--"><Minus/></button>
          <button class="count" @click="modal='count'">{{size}}<span> 人</span></button>
          <button aria-label="增加人数" :disabled="size>=12" @click="size++"><Plus/></button>
        </div>
      </div>
      <button v-if="!nation" class="poolEntry" @click="modal='pool'"><b>武将池</b><span>{{poolError(roster,size)?'席位不足':poolTitle}}</span><small>界 · SP · 神将　›</small></button>
      <button class="primary large" @click="practice()" :disabled="offline||busy"><Swords/>单人演练</button>
      <div class="duo">
        <button class="secondary" :disabled="busy||offline" @click="enter('create')"><UserRoundPlus/>{{createPass?'创建口令房':'创建房间'}}</button>
        <button class="secondary" :disabled="busy||offline" @click="code='';joinPass='';modal='join'"><DoorOpen/>加入房间</button>
      </div>
      <div class="classicSetup"><button @click="modal='heroes'">换将 · {{practiceLabel}} <ScrollText/></button><button class="historyKey" @click="modal='record'">{{account?.rooms.length?'回座 · 战绩':'我的战绩'}}</button><button @click="modal='count'">{{classicTitle}} · 模式 <CircleHelp/></button></div>
    </div>
  </main>
  <footer v-if="!s"><span>贰 至 拾 贰 人</span><b>◆</b><span>群 英 谱 · 军 争 篇</span></footer>
  <main v-else-if="s.phase==='lobby'" class="panel waiting">
    <div class="eyebrow">三 国 杀　 /　{{classicTitle}}</div>
    <h2>集结将领</h2>
    <div class="lobbycode">
      <button @click="copy(s.code)">房间码 <strong>{{s.code}}</strong><Copy :size="16"/></button>
      <button @click="modal='invite'"><Share2 :size="17"/>邀请好友</button>
    </div>
    <div class="lobbyTools">
      <span v-if="s.locked">需口令</span><span>人机 · {{levels[s.difficulty||'normal']}}</span>
      <button v-if="!nation" class="roomPool" @click="modal='pool'">武将池 · {{poolTitle}}</button>
      <ChatButton v-if="s.code"/>
      <button v-if="isHost" @click="modal='manage'">管理房间</button>
    </div>
    <div v-if="!nation&&s.allowHeroPick===false" class="randomHeroes" role="status">
      <Shuffle :size="17" aria-hidden="true"/>本局不支持自选武将，开局随机分配
    </div>
    <div v-else-if="!nation&&s.size>=4" class="randomHeroes" role="status">
      <ScrollText :size="17"/>{{s.roster?.free?'主公先选，其余玩家从合法武将中自由选择':'开局分配身份，主公最多五选一，其他人最多三选一'}}
    </div>
    <section v-else-if="s.draft" class="draft">
      <small>{{s.pick!=null?'已选 '+heroes[s.pick].name:s.people[s.me].ready?'已准备 · 随机武将':s.roster?.free?'全池自选 · 可选 '+s.draft.length+' 张':s.draft.length===3?'三选一 · 不选则随机分配':'候选 '+s.draft.length+' 张 · 不选则随机分配'}}</small>
      <div :class="{freeGrid:s.roster?.free}">
        <button v-for="h in s.draft" :key="h" :disabled="busy||offline||s.people[s.me].ready" :class="{chosen:s.pick===h}" @click="act('choose',{hero:h})">
          <GeneralFace :id="h"/><span>{{heroes[h].name}}<small>{{heroes[h].team}} · {{heroes[h].hp}} 体力</small></span>
        </button>
      </div>
      <button v-if="s.redraws&&!s.people[s.me].ready" class="redraw" :disabled="busy||offline" @click="act('redraw')">换一批 · 余 {{s.redraws}} 次</button>
      <p v-if="s.pick!=null">{{heroes[s.pick].skills.map(t=>t[0].split('（')[0]).join(' · ')}}</p>
    </section>
    <div class="roomlist">
      <div v-for="i in s.size" :key="i" :class="{absent:!s.people[i-1]}">
        <b>{{String(i).padStart(2,'0')}}</b>
        <span>{{s.people[i-1]?.name||'等待加入'}}<i v-if="i===s.me+1">我</i></span>
        <small v-if="s.people[i-1]">{{!s.people[i-1].online?'离线':i===s.host+1?'房主':s.people[i-1].ready?'已准备':'未准备'}}</small>
      </div>
    </div>
    <p>{{s.people.length}} / {{s.size}} 位将领入席　·　{{arrangement}}</p>
    <button v-if="isHost" class="primary" @click="act('start')" :disabled="!canStart||busy||offline">{{!canStart?'等待玩家准备':s.people.length===s.size?'开始对局':'补入 '+(s.size-s.people.length)+' 名人机并开战'}}</button>
    <button v-else class="primary" @click="act('ready')" :disabled="busy||offline">{{s.people[s.me].ready?'取消准备':'准备开战'}}</button>
  </main>
  <HeroDraft v-else-if="s.phase==='draft'&&s.selection" :s="s" :selection="s.selection"/>
  <Classic v-else-if="s.classic" :s="s" :v="s.classic"/>
</div>
<div v-if="modal&&titles[modal]" class="veil" @click.self="modal=''">
  <section role="dialog" aria-modal="true" :aria-label="titles[modal]" class="panel modal" :class="{wide:['pool','heroes','guide'].includes(modal),poolModal:modal==='pool'}" >
    <button class="close" aria-label="关闭" @click="modal=''"><X/></button>
    <h2>{{modal==='leave'&&confirmExit?'确认永久退出？':titles[modal]}}</h2>
    <template v-if="modal==='resume'">
      <p v-if="!resumeRooms.length">暂无可继续的对局，请到我的战绩查看。</p>
      <button v-for="r in resumeRooms" :key="r.code" class="resumeGame" :disabled="busy||offline" @click="enter('recover',r.code,true)">
        <b>房间 {{r.code}}</b><small>{{r.size}} 人 · {{roomStatus(r)}}</small><ChevronRight/>
      </button>
    </template>
    <p v-if="modal==='pool'&&s?.serverBans?.length">本服固定禁用 {{s.serverBans.map(i=>heroes[i].name).join('、')}}</p>
    <RosterPicker v-if="modal==='pool'&&!nation" :fixed="s?.serverBans" :model="currentPool" :manual="s?.allowHeroPick??allowHeroPick" :n="capacity" :room="!!s" :locked="!!s&&!isHost" :busy="busy||offline" @apply="savePool"/>
    <PlayerHistory v-if="modal==='record'"/>
    <form v-if="modal==='join'" @submit.prevent="enter('join')">
      <label>六位房间码<input v-model="code" inputmode="numeric" maxlength="6" placeholder="请输入房间码" autocomplete="off" required pattern="[0-9]{6}" autofocus></label>
      <label>房间口令（选填）<input v-model="joinPass" type="password" maxlength="32" placeholder="没有口令可留空" autocomplete="off"></label>
      <button type="button" v-if="account?.rooms.some(r=>r.code===code)" class="primary" :disabled="busy" @click="enter('recover',code)">回到原座位</button>
      <button v-else class="primary" :disabled="busy||!/^\d{6}$/.test(code)">进入房间</button>
      <button type="button" class="secondary watchBtn" :disabled="busy||!/^\d{6}$/.test(code)" @click="enter('watch')">只观战 · 不占座</button>
    </form>
    <form v-if="modal==='profile'" @submit.prevent="saveName">
      <label>昵称<input v-model="nickname" maxlength="10" placeholder="你的名字" required></label>
      <div class="faces"><button type="button" v-for="i in heroIds" :key="i" :class="{chosen:i===image}" @click="image=i" :aria-label="heroes[i].name"><GeneralFace :id="i"/></button></div>
      <button class="primary"><Check/>保存名帖</button>
    </form>
    <template v-if="modal==='manage'&&s&&isHost&&s.phase==='lobby'">
      <p>{{nation?'调整人数、难度或座次后，其他玩家需要重新准备。':'更改选将方式会清空已选武将。调整选将方式、人数、难度或座次后，其他玩家需要重新准备。'}}</p>
      <div class="lobbyTools">
        <button :disabled="offline||busy||s.size<=Math.max(nation?4:2,s.people.length)" @click="act('resize',{size:s.size-1})" aria-label="房间减少人数"><Minus/></button>
        <b>{{s.size}} 人 · {{classicTitle}}</b>
        <button :disabled="offline||busy||s.size>=(nation?8:12)" @click="act('resize',{size:s.size+1})" aria-label="房间增加人数"><Plus/></button>
      </div>
      <button v-if="!nation" class="poolEntry" @click="modal='pool'"><b>武将池</b><span>{{poolTitle}}</span><small>界 · SP · 神将　›</small></button>
      <HeroPickSwitch v-if="!nation" managing :free="s.roster?.free" :identity="s.size>=4" :enabled="s.allowHeroPick!==false" :disabled="busy||offline" @change="act('heroPick',{allowHeroPick:$event})"/>
      <p>人机难度</p>
      <div class="levelChoice"><button v-for="(label,id) in levels" :key="id" :disabled="busy||offline" :class="{chosen:id===s.difficulty}" @click="act('difficulty',{difficulty:id})">{{label}}</button></div>
      <p>选择两名玩家互换座次</p>
      <div v-for="(u,i) in s.people" :key="i" class="lobbyTools manageSeat">
        <button :class="{chosen:i===firstSeat||i===secondSeat}" @click="removeSeat=-1;firstSeat<0||secondSeat>=0||firstSeat===i?(firstSeat=firstSeat===i?-1:i,secondSeat=-1):secondSeat=i">{{i+1}} · {{u.name}} {{i===s.host?'（房主）':''}}</button>
        <button v-if="i!==s.host&&u.online&&!u.bot" :disabled="busy||offline" @click="handOver(i)">转交房主</button>
        <button v-if="i!==s.host" @click="removeSeat=i;firstSeat=secondSeat=-1">移出</button>
      </div>
      <button v-if="secondSeat>=0" class="primary" :disabled="offline||busy" @click="act('swap',{seat:firstSeat,other:secondSeat})">互换座次</button>
      <div v-if="removeSeat>=0&&s.people[removeSeat]" class="duo"><button class="secondary" @click="removeSeat=-1">取消</button><button class="primary" :disabled="busy||offline" @click="kick(removeSeat,s.key)">确认移出 {{s.people[removeSeat].name}}</button></div>
    </template>
    <template v-if="modal==='leave'">
      <p v-if="offline">正在恢复连接，席位仍保留。重连后才能确认离开。</p>
      <template v-if="canStepAway&&!confirmExit">
        <p>暂离会保留席位。用原浏览器打开同一地址，点首页的<b>「继续对局」</b>即可回座。</p>
        <p v-if="!companions.some(p=>p.online)">全员离线后牌局暂停，最多保留 6 小时。</p>
        <p v-else-if="s?.phase==='draft'">选将倒计时继续，超时后系统会代选武将。</p>
        <p v-else>其他玩家仍在对战，人机会临时接手。回座后从当前进度继续。</p>
        <button class="primary" :disabled="offline||busy" @click="stepAway"><DoorOpen/>暂时离开</button>
        <div class="duo">
          <button class="secondary danger" :disabled="offline||busy" @click="confirmExit=true">永久退出</button>
          <button class="secondary" @click="modal=''">取消</button>
        </div>
      </template>
      <template v-else>
        <p v-if="canStepAway">{{companions.length?'你的席位将由人机永久接管。':'你是最后一名真人，退出后房间将关闭。'}}<b>退出后无法回座。</b></p>
        <p v-else>{{s?.code?'将返回主界面，释放当前席位。':'本局演练进度将清除。'}}</p>
        <div class="duo">
          <button class="secondary" @click="modal=''">取消</button>
          <button class="primary" :class="{danger:canStepAway}" :disabled="offline||busy" @click="leave">确认离开</button>
        </div>
      </template>
    </template>
    <template v-if="modal==='invite'">
      <p v-if="s?.locked">房间需要口令，请另外告知好友。邀请链接和二维码不含口令。</p>
      <p>同一网络下扫码加入，或在游戏首页输入房间码 <b>{{s?.code}}</b>。</p>
      <img class="qr" v-if="qr&&!(base===myOrigin&&['127.0.0.1','localhost'].includes(hostName))" :src="qr" alt="同一局域网扫码加入房间"/>
      <div class="ruleSwitch" v-if="bases.length>1"><button v-for="addr in bases" :key="addr" :class="{chosen:addr===base}" @click="base=addr">{{addr.split('//')[1]}}</button></div>
      <p class="link">{{inviteUrl}}</p>
      <p v-if="base===myOrigin&&['127.0.0.1','localhost'].includes(hostName)">本机地址仅能在这台电脑上访问。跨设备请用局域网模式，从电脑的局域网地址进入后再分享。</p>
      <button class="primary" @click="copy(inviteUrl)"><Copy/>复制邀请链接</button>
      <button v-if="supportsShare" class="secondary" @click="share"><Share2/>系统分享</button>
    </template>
    <template v-if="modal==='count'">
      <div class="counts"><button v-for="i in 11" :key="i" :class="{chosen:size===i+1}" @click="size=i+1">{{i+1}} 人</button></div>
      <div class="ruleSwitch">
        <button :class="{chosen:!nation}" @click="variant='classic'">{{size===2?'单挑':size===3?'斗地主':'身份局'}}</button>
        <button :class="{chosen:nation}" @click="if(size<4||size>8)size=6;variant='nation'">国战 · 4～8 人</button>
      </div>
      <p>{{nation?'简化国战，每人分配两名同势力武将，势力公开，共享两套技能。体力上限取平均值向下取整，最后存活的势力获胜。':size===2?'简化单挑，双方按武将体力开局，击败对手获胜。':size===3?'简化斗地主，地主先手并加一点体力，两名农民合力对抗地主。':'5 人和 8 人按手册分配身份。其余人数为补充配比。主公先手，其他人的身份在阵亡或终局时公开。'}}</p>
      <p>人机难度</p>
      <div class="levelChoice"><button v-for="(label,id) in levels" :key="id" :class="{chosen:id===difficulty}" @click="difficulty=id">{{label}}</button></div>
      <button v-if="!nation" class="poolEntry" @click="modal='pool'"><b>武将池</b><span>{{poolTitle}}</span><small>界 · SP · 神将　›</small></button>
      <HeroPickSwitch v-if="!nation" :free="roster.free" :identity="size>=4" :enabled="allowHeroPick" @change="allowHeroPick=$event"/>
      <PresetPanel/>
      <label>创建房间口令（选填）<input type="password" v-model="createPass" maxlength="32" placeholder="4 至 32 个字符，仅本次开房使用" autocomplete="new-password"></label>
      <p>{{arrangement}}</p><p>单人演练补齐人机。联机房间最多接纳所选人数，空位可由人机补足。</p>
      <button class="primary" @click="modal=''">确定</button>
    </template>
    <ClassicBook v-if="(modal==='heroes'||modal==='guide')" :key="modal" :roster="modal==='heroes'" :can-pick="!s" />
  </section>
</div>
<div class="toast" v-if="message||offline" role="status">{{message||'正在恢复连接…'}}</div>
<RoomChat v-if="s?.code&&chat.opened" :s="s"/>
</template>
