import {tabStore} from './browserStorage'
import {computed,reactive,ref,shallowRef,watch} from 'vue'
import type {Ref} from 'vue'
import type {Socket} from 'socket.io-client'
import type {Snap} from '../shared/room'
import {CHAT_HISTORY,chatProblem,cleanChat} from '../shared/chat'
import type {ChatLine,ChatState,ChatReply} from '../shared/chat'

const prefsKey='roomChatPrefs'
type Prefs={channel:string,self:string,read:number,muted:string[]}
export function createRoomChat(socket:Socket,snap:Ref<Snap|null>,offline:Ref<boolean>){
  const channel=ref(''),members=shallowRef<string[]>([]),lines=shallowRef<ChatLine[]>([])
  const opened=ref(false),draft=ref(''),sending=ref(false),error=ref('')
  const muted=ref<string[]>([]),read=ref(0)
  const self=computed(()=>members.value[snap.value?.me??-1])
  const dead=computed(()=>snap.value?.phase==='classic'&&!!snap.value.classic?.ps[snap.value.me].dead)
  const enabled=computed(()=>!!channel.value&&!!self.value&&!offline.value&&!dead.value)
  const visible=computed(()=>lines.value.filter(line=>!muted.value.includes(line.from)))
  const unread=computed(()=>visible.value.filter(line=>line.seq>read.value&&line.from!==self.value).length)
  const bubbles=reactive(new Map<string,ChatLine>())
  const timers=new Map<string,number>()
  let serial=0
  function removeBubble(id:string){
    clearTimeout(timers.get(id))
    timers.delete(id)
    bubbles.delete(id)
  }
  function clearBubbles(){for(const id of timers.keys())removeBubble(id)}
  function reset(){
    channel.value='';members.value=[];lines.value=[];muted.value=[];read.value=0
    opened.value=false;draft.value='';sending.value=false;error.value=''
    clearBubbles()
  }
  function savePrefs(){
    if(!channel.value||!self.value)return
    // Only store local preferences and a cursor. Messages and drafts stay in memory.
    const data:Prefs={channel:channel.value,self:self.value,read:read.value,muted:muted.value}
    try{tabStore.setItem(prefsKey,JSON.stringify(data))}catch{}
  }
  function markRead(){
    if(!opened.value||document.hidden)return
    read.value=lines.value.at(-1)?.seq??0
    savePrefs()
  }
  function toggleMute(id:string){
    if(!id||id===self.value)return
    if(muted.value.includes(id))muted.value=muted.value.filter(v=>v!==id)
    else{muted.value.push(id);removeBubble(id)}
    savePrefs()
  }
  socket.on('chat:sync',(state:ChatState)=>{
    if(state.code!==snap.value?.code)return
    const fresh=channel.value!==state.channel
    if(fresh)reset()
    channel.value=state.channel
    members.value=state.members
    if(state.history)lines.value=state.history.slice(-CHAT_HISTORY)
    if(fresh){
      read.value=lines.value.at(-1)?.seq??0
      try{
        const prefs=JSON.parse(tabStore.getItem(prefsKey)||'null') as Prefs|null
        if(prefs?.channel===state.channel&&prefs.self===self.value&&Array.isArray(prefs.muted)){
          muted.value=prefs.muted
          read.value=prefs.read
        }
      }catch{}
      savePrefs()
    }
    markRead()
  })
  socket.on('chat:line',(event:{channel:string,line:ChatLine})=>{
    const {line}=event
    if(event.channel!==channel.value||line.seq<=(lines.value.at(-1)?.seq??0))return
    lines.value=[...lines.value,line].slice(-CHAT_HISTORY)
    markRead()
    if(muted.value.includes(line.from)||snap.value?.phase!=='classic'||document.hidden)return
    removeBubble(line.from)
    bubbles.set(line.from,line)
    timers.set(line.from,window.setTimeout(()=>removeBubble(line.from),3000))
  })
  watch(snap,(s,old)=>{
    if(!s?.code){
      reset()
      return
    }
    if(s.phase!==old?.phase)clearBubbles()
    if(s.phase!==old?.phase||s.key!==old?.key&&
      (s.classic?.actor===s.me||s.phase==='draft'&&!!s.draft?.length))opened.value=false
    if(dead.value)draft.value=''
  },{flush:'sync'})
  watch(opened,v=>{if(v){error.value='';markRead()}})
  document.addEventListener('visibilitychange',markRead)
  async function send(quick?:string){
    if(!enabled.value||sending.value||!socket.connected)return false
    const text=cleanChat(quick??draft.value)
    error.value=chatProblem(text)
    if(error.value)return false
    const room=channel.value,original=draft.value
    sending.value=true
    try{
      const id=Date.now()+'-'+(++serial)
      const result=await socket.timeout(4500).emitWithAck('chat:send',{channel:room,text,id}) as ChatReply
      if(room!==channel.value)return false
      if(!result.ok){error.value=result.error||'发送失败';return false}
      if(quick==null&&draft.value===original)draft.value=''
      return true
    }catch{
      if(room===channel.value)error.value='未收到发送确认，请先核对聊天记录'
      return false
    }finally{
      if(room===channel.value)sending.value=false
    }
  }
  function forgetPrefs(){tabStore.removeItem(prefsKey)}
  return reactive({forgetPrefs,opened,draft,visible,muted,members,self,unread,sending,error,enabled,dead,bubbles,toggleMute,send})
}
