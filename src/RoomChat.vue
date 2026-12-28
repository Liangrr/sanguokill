<script setup lang="ts">
import {computed,ref,watch,onMounted,onUnmounted,nextTick} from 'vue'
import {MessageCircle,SendHorizontal,Smile,UsersRound,VolumeX,Volume2,X,Zap,Clock3,ChevronDown} from 'lucide-vue-next'
import {officers} from '../shared/book'
import {CHAT_LENGTH,CHAT_HISTORY,cleanChat,chatProblem} from '../shared/chat'
import type {Snap} from '../shared/room'
import {chat,offline,delta} from './session'
import GeneralFace from './GeneralFace.vue'

const props=defineProps<{s:Snap}>()
const quick=['主公，臣是忠臣啊！','集火此人！','先杀内奸！','谁有桃？救我一命！','留个无懈可击！','不要杀我，自己人！','诸位，且听我一言！','此仇，我记下了！']
const emojis=['👍','👏','🙏','🤝','😂','😅','😎','🤔','😱','😭','😏','😤','🍑','🍶','⚔️','🛡️','🔥','🐉']
const panel=ref<HTMLDialogElement>(),list=ref<HTMLElement>()
const tab=ref<'quick'|'emoji'|'members'|''>('')
const more=ref(false),clock=ref(Date.now())
const count=computed(()=>Array.from(cleanChat(chat.draft)).length)
const canSend=computed(()=>chat.enabled&&!chat.sending&&!chatProblem(cleanChat(chat.draft)))
const left=computed(()=>Math.max(0,Math.ceil((props.s.deadline-clock.value-delta.value)/1000)))
const acting=computed(()=>props.s.phase==='draft'?props.s.draft?.length:props.s.classic?.actor===props.s.me)
const people=computed(()=>chat.members.flatMap((id,i)=>{
  const seat=props.s.people[i]
  return id&&seat&&!seat.bot?[{id,i,name:seat.name,online:seat.online}]:[]
}))
const fmt=new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})
function close(){chat.opened=false}
function bottom(){
  if(list.value)list.value.scrollTop=list.value.scrollHeight
  more.value=false
}
function atBottom(){
  const el=list.value
  return !el||el.scrollHeight-el.scrollTop-el.clientHeight<42
}
function setTab(name:typeof tab.value){
  tab.value=tab.value===name?'':name
  chat.error=''
}
watch(()=>chat.visible.at(-1)?.seq,async()=>{
  const follow=atBottom()||chat.visible.at(-1)?.from===chat.self
  await nextTick()
  if(follow)bottom()
  else more.value=true
})
watch(tab,async()=>{await nextTick();bottom()})
watch(()=>chat.dead,()=>{tab.value='';chat.error=''})
async function send(text?:string){
  if(await chat.send(text)){tab.value='';await nextTick();bottom()}
}
const viewport=window.visualViewport
function fit(){
  if(!panel.value)return
  panel.value.style.setProperty('--chatH',(viewport?.height??innerHeight)+'px')
  panel.value.style.setProperty('--chatTop',(viewport?.offsetTop??0)+'px')
}
const timer=setInterval(()=>clock.value=Date.now(),250)
onMounted(()=>{
  fit()
  panel.value?.showModal()
  bottom()
  viewport?.addEventListener('resize',fit)
  viewport?.addEventListener('scroll',fit)
  window.addEventListener('resize',fit)
})
onUnmounted(()=>{
  clearInterval(timer)
  viewport?.removeEventListener('resize',fit)
  viewport?.removeEventListener('scroll',fit)
  window.removeEventListener('resize',fit)
})
</script>
<template>
  <dialog ref="panel" aria-label="房间聊天" class="chatPanel" @cancel.prevent="close" @click.self="close">
    <section class="chatSheet">
      <header>
        <div class="chatTitle"><MessageCircle/><h2>房间聊天</h2>
          <small v-if="acting&&s.deadline" class="chatClock"><Clock3/>{{left}} 秒</small>
          <small v-else>全房可见</small>
        </div>
        <button type="button" class="memberKey" aria-label="成员与屏蔽" :aria-pressed="tab==='members'" @click="setTab('members')">
          <UsersRound/>{{people.length}}
        </button>
        <button type="button" class="chatClose" aria-label="关闭聊天" autofocus @click="close"><X/></button>
      </header>
      <div v-if="tab==='members'" class="chatMembers">
        <p>屏蔽后，你将看不到对方的消息和气泡。</p>
        <div v-for="u in people" :key="u.id">
          <span class="seatNumber">{{u.i+1}}</span>
          <b>{{u.name}}</b>
          <small v-if="!u.online">离线</small>
          <span v-if="u.id===chat.self" class="meTag">我</span>
          <button v-else :aria-pressed="chat.muted.includes(u.id)" @click="chat.toggleMute(u.id)">
            <template v-if="chat.muted.includes(u.id)"><Volume2/>取消屏蔽</template>
            <template v-else><VolumeX/>屏蔽</template>
          </button>
        </div>
      </div>
      <button v-if="tab==='members'" class="returnChat" @click="tab=''">返回聊天</button>
      <template v-else>
        <div ref="list" class="chatLog" role="log" aria-live="polite" aria-label="聊天记录" @scroll="atBottom()&&(more=false)">
          <div v-if="!chat.visible.length" class="chatEmpty">
            <MessageCircle/>
            <b>与同房玩家聊聊吧</b>
            <span>最近 {{CHAT_HISTORY}} 条消息仅在房间内保留</span>
          </div>
          <article v-for="m in chat.visible" :key="m.seq" :class="{mine:m.from===chat.self}">
            <GeneralFace v-if="m.hero!=null" :id="m.hero"/>
            <span v-else class="seatNumber">{{m.seat+1}}</span>
            <div class="lineBody">
              <div class="lineMeta">
                <b>{{m.from===chat.self?'我':m.name}}</b>
                <span>{{m.seat+1}}席{{m.hero!=null?' · '+officers[m.hero].name:''}}</span>
                <time>{{fmt.format(m.at)}}</time>
              </div>
              <p dir="auto">{{m.text}}</p>
            </div>
          </article>
        </div>
        <button v-if="more" class="newest" @click="bottom"><ChevronDown/>查看新消息</button>
        <div v-if="chat.dead||offline||!chat.enabled" class="readOnly" role="status">
          {{offline?'正在恢复连接…':chat.dead?'已阵亡，仅可查看。结算后恢复发言。':'正在连接聊天…'}}
        </div>
        <footer v-else>
          <div v-if="tab==='quick'||tab==='emoji'" class="choices" :class="{emoji:tab==='emoji'}">
            <button v-for="v in tab==='emoji'?emojis:quick" :key="v" :disabled="chat.sending" type="button" @click="send(v)">{{v}}</button>
          </div>
          <div class="chatTools">
            <button type="button" :aria-pressed="tab==='quick'" @click="setTab('quick')"><Zap/>快捷喊话</button>
            <button type="button" :aria-pressed="tab==='emoji'" @click="setTab('emoji')"><Smile/>表情</button>
            <span class="length" :class="{over:count>CHAT_LENGTH}">{{count}} / {{CHAT_LENGTH}}</span>
          </div>
          <div v-if="chat.error" class="chatError" role="alert">{{chat.error}}</div>
          <form @submit.prevent="send()">
            <input v-model="chat.draft" type="text" aria-label="聊天内容" placeholder="发送给全房玩家…" maxlength="320" enterkeyhint="send" autocomplete="off" @input="chat.error=''" @focus="tab=''" @keydown.enter="($event.isComposing||$event.keyCode===229)&&$event.preventDefault()"/>
            <button class="sendLine" type="submit" :disabled="!canSend"><SendHorizontal/>发送</button>
          </form>
        </footer>
      </template>
    </section>
  </dialog>
</template>
<style scoped>
.chatPanel{--chatH:100dvh;--chatTop:0px;position:fixed;inset:var(--chatTop) 0 auto;max-width:none;max-height:none;margin:0;width:100%;height:var(--chatH);padding:max(10px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));border:none;background:none;color:#f3e8d1;overflow:hidden;container-type:size}
.chatPanel[open]{display:flex;align-items:flex-end;justify-content:flex-start}
.chatPanel::backdrop{background:#010d1859}
.chatSheet{width:min(388px,100%);height:min(550px,100%);display:flex;flex-direction:column;isolation:isolate;overflow:hidden;border:1px solid #c9a473;border-radius:12px;background:linear-gradient(145deg,#163943f7,#091c26f5 60%);box-shadow:0 16px 56px #030d15a8,inset 0 0 0 3px #08161ab3,inset 0 0 35px #0003;backdrop-filter:blur(12px);font:14px/1.45 system-ui,"PingFang SC",sans-serif;animation:chatEnter .17s ease-out}
@keyframes chatEnter{from{transform:translateY(10px);opacity:.35}}
@media(prefers-reduced-motion:reduce){.chatSheet{animation:none}}
@media(min-width:800px) and (min-height:660px){.chatPanel{padding:24px}.chatSheet{margin:0 0 2vh 4vw}}
.chatSheet header,.chatTitle,.lineMeta,.chatMembers>div,.chatTools,.chatSheet form{display:flex;align-items:center}
.chatSheet header{padding:6px 10px 6px 16px;border-bottom:1px solid var(--hair);background:linear-gradient(105deg,#58382656,transparent);color:#f2d297}
.chatSheet h2{font:600 19px/1.2 var(--serif);letter-spacing:.04em;white-space:nowrap}
.chatTitle{gap:8px;flex:1}
.chatTitle>svg{width:20px;height:20px}
.chatTitle small{font:12px system-ui;color:#b3cecc}
.chatTitle .chatClock{color:#ffcf8b;display:flex;gap:3px;align-items:center}
.chatClock svg{width:14px}
.chatSheet button{min-height:34px;gap:5px;border-radius:6px;padding:0 9px;white-space:nowrap;color:#f6d69b}
.chatSheet button:hover,.chatSheet button[aria-pressed=true]{background:#efc87f1f;color:#ffe5b0}
.chatSheet button:focus-visible{outline-offset:-2px}
.chatSheet .chatClose{margin-left:4px;font-size:17px}
.chatLog,.chatMembers{min-height:0;flex:1;overflow:auto;overscroll-behavior:contain;scrollbar-color:#a48b6259 transparent;scrollbar-width:thin;padding:14px}
.chatLog{user-select:text}
.chatEmpty{width:100%;min-height:100%;display:grid;justify-items:center;align-content:center;gap:6px;color:#adc6c9;font-size:12px}
.chatEmpty b{font:17px var(--serif);color:#ead9b9}
.chatEmpty svg{width:31px;height:31px;margin:0 auto 4px;color:#cda974}
.chatLog article{display:flex;align-items:flex-start;gap:9px}
.chatLog article+article{margin-top:15px}
.chatLog .mine{flex-direction:row-reverse}
.chatLog .generalFace,.seatNumber{width:31px;height:31px;border-width:1px;flex-shrink:0}
.seatNumber{display:grid;place-items:center;background:radial-gradient(circle at 35% 20%,#49726b,#1a3638);color:#f5dcaf;border:1px solid #c7ab78;border-radius:50%;box-shadow:inset 0 0 0 2px #13292d;line-height:1;font:600 15px var(--serif)}
.mine .seatNumber{background:linear-gradient(150deg,#91513a,#562e25)}
.lineBody{max-width:calc(100% - 40px);min-width:0}
.lineMeta{gap:6px;font:12px/1.35 system-ui;color:#a1c0c2;white-space:nowrap;margin-bottom:4px}
.lineMeta b{overflow:hidden;text-overflow:ellipsis;color:#f3dea8;min-width:0;unicode-bidi:isolate}
.lineMeta time{font-size:11px;color:#aac1c3}
.mine .lineMeta{flex-direction:row-reverse}
.lineBody p{width:fit-content;max-width:100%;overflow-wrap:anywhere;border-radius:2px 10px 10px;padding:7px 11px;background:#23424c;color:#f6f5ec;font-size:15px;box-shadow:inset 0 0 0 1px #99c8c116}
.mine p{margin-left:auto;border-radius:10px 2px 10px 10px;background:#ead5ac;color:#322418}
.chatMembers p,.readOnly{color:#b7cfcf;font-size:13px}
.chatMembers>div{gap:10px;padding:10px 0;border-bottom:1px solid #9f966b40}
.chatMembers b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.chatMembers button,.meTag{margin-left:auto}
.chatMembers small,.meTag{color:#a5cfc9;white-space:nowrap}
.chatMembers button,.returnChat,.newest{border:1px solid var(--hair)}
.returnChat,.newest{margin:4px 12px 12px}
.chatSheet .newest{align-self:center;min-height:28px;margin:0 0 5px;font-size:12px}
.chatSheet footer,.readOnly{display:block;opacity:1;color:inherit;margin:0;width:100%;text-shadow:none;font:inherit;padding:6px 12px 12px;border-top:1px solid var(--hair);background:#03121b55}
.readOnly{padding:15px;color:#efce98;text-align:center;font-size:13px}
.chatTools{gap:5px;margin:0 -5px 4px}
.length{margin-left:auto;color:#b4cecb;font-size:12px;padding-right:7px}
.over,.chatError{color:#ffb794}
.chatError{font-size:12px;margin:0 0 4px}
.chatSheet form{gap:8px}
.chatSheet input{margin:0;font-size:16px;padding:7px 10px;height:40px;min-width:0;flex:1;background:#05151c;color:#fffae9}
.chatSheet input::placeholder{color:#89a7aa}
.chatSheet input:focus{border-color:#ebc68c;outline:none}
.chatSheet .sendLine{min-height:40px;background:linear-gradient(180deg,#f4d498,#c59657);color:#352414;font-weight:600;padding:0 14px}
.chatSheet button:disabled{opacity:.47}
.choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;overflow:auto;overscroll-behavior:contain;max-height:min(168px,35cqh);padding:2px 0 6px}
.choices button{background:#23404a;border:1px solid #beaa7750;white-space:normal;font-size:13px;line-height:1.25;padding:4px;color:#fff1d6}
.choices.emoji{grid-template-columns:repeat(6,minmax(0,1fr))}
.emoji button{font-size:21px}
@container (max-height:380px){
  .chatSheet header{padding-block:1px}
  .chatSheet footer{padding:2px 9px 7px}
  .chatTools{margin-bottom:0}
  .chatSheet input,.chatSheet .sendLine{min-height:34px;height:34px}
  .chatLog,.chatMembers{padding-block:7px}
  .chatLog article+article{margin-top:8px}
  .chatEmpty svg{display:none}
  .choices.emoji{grid-template-columns:repeat(9,minmax(0,1fr));gap:3px}
  .emoji button{padding:0;font-size:19px;min-height:30px}
}
@container (max-height:245px){
  .chatSheet header{padding-block:0}
  .chatSheet button{min-height:29px}
  .chatEmpty span,.chatTitle small:not(.chatClock){display:none}
  .chatSheet footer{max-height:calc(100% - 34px);overflow-y:auto}
}
@container (max-width:335px){
  .chatTitle{gap:5px}.chatTitle>svg{display:none}
  .chatTitle h2{font-size:17px}
  .chatSheet button{padding-inline:6px}
  .choices button{padding-inline:3px}
}
</style>
