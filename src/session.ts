import {preferencesStore,tabStore} from './browserStorage'
import {shallowRef, ref, watch} from 'vue'
import {io} from 'socket.io-client'
import {createRoomChat} from './roomChat'
import {allHeroIds,candidates,poolError,readPool,standardPool} from '../shared/pool'
import type {HeroPool} from '../shared/pool'
import {nickname} from '../shared/chat'
import {heroIds} from '../shared/book.ts'
import type {PublicBoard,Intent,Room,Snap,Variant} from '../shared/room.ts'
import type {Difficulty} from '../shared/classic'
import {command,room,snapshot,expire} from '../shared/room.ts'

export const levels={easy:'简单',normal:'普通',hard:'困难',expert:'专家'} as const
const savedLevel=preferencesStore.getItem('botLevel')
export const difficulty=ref<Difficulty>(savedLevel==='easy'||savedLevel==='hard'||savedLevel==='expert'?savedLevel:'normal')
watch(difficulty,v=>preferencesStore.setItem('botLevel',v))
export const variant=ref<Variant>('classic')
export const allowHeroPick=ref(preferencesStore.getItem('allowHeroPick')!=='0')
watch(allowHeroPick,v=>preferencesStore.setItem('allowHeroPick',v?'1':'0'))
// 仅手动指定的演练跳过身份局五选一。旧的默认赵云偏好不应关闭新流程。
export const fixedPractice=ref(preferencesStore.getItem('fixedPractice')==='1')
watch(fixedPractice,v=>preferencesStore.setItem('fixedPractice',v?'1':'0'))
function savedHero(key:string,fallback:number){
  const id=Number(preferencesStore.getItem(key)??fallback)
  return (key==='avatar'?heroIds:allHeroIds).includes(id)?id:fallback
}
export const general=ref(savedHero('standardHero',11))
export const name=ref(nickname(preferencesStore.getItem('sailor')||'')||'无名客'+(Math.floor(Math.random()*900)+100))
const savedSize=Number(preferencesStore.getItem('size'))
export const size=ref(Number.isInteger(savedSize)&&savedSize>=2&&savedSize<=12?savedSize:5)
function savedPool(){
  try{return readPool(JSON.parse(preferencesStore.getItem('heroPool')||'null'),2)}
  catch{return standardPool()}
}
export const roster=ref(savedPool())
watch(roster,v=>preferencesStore.setItem('heroPool',JSON.stringify(v)))
export function applyPool(pool:HeroPool){
  roster.value=pool
  const ids=candidates(pool,size.value)
  if(!ids.includes(general.value)){
    general.value=ids[0]??11
    fixedPractice.value=false
  }
}
function checkPool(){
  if(variant.value==='nation')return true
  const error=poolError(roster.value,size.value)
  if(error){modal.value='pool';toast(error);return false}
  return true
}
export const avatar=ref(savedHero('avatar',0))
export const snap=shallowRef<Snap|null>(null),message=ref(''),offline=ref(false),busy=ref(false)
export const invite=new URLSearchParams(location.search).get('room')
export const modal=ref(invite?'join':'')
export const code=ref(invite||'')
export const createPass=ref(''),joinPass=ref('')
export const observing=shallowRef<PublicBoard|null>(null)
let spectator:{code:string,password:string}|null=null
export const delta=ref(0)
type GameSummary={report?:string,started:number,mode:string,size:number,role:string,hero:string,result:string,winner:string}
type Account={id:string,name:string,games:number,wins:number,draws:number,departures:number,
  roles?:{role:string,games:number,wins:number}[],heroes:{hero:string,games:number,wins:number}[],ranking:{place:number,mine:number,wins:number,games:number}[],history:GameSummary[],rooms:{code:string,phase:string,size:number,online:boolean,paused:boolean}[]}
export const account=shallowRef<Account|null>(null),profileState=ref<'loading'|'ok'|'error'>('loading')
async function deviceRequest(method:string){
  const ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),5500)
  try{
    const res=await fetch('/api/me',{method,cache:'no-store',headers:{'X-SGS-Client':'1'},signal:ctl.signal})
    if(!res.ok)throw Error()
    return await res.json()
  }catch{throw Error('无法连接游戏服务，请检查是否在同一网络')}
  finally{clearTimeout(timeout)}
}
let revision=0
export async function loadAccount(){
  const id=++revision
  profileState.value='loading'
  try{
    const data=await deviceRequest('GET')
    if(revision===id){account.value=data.player;profileState.value='ok'}
  }catch{if(revision===id)profileState.value='error'}
}
const socket=io({auth:{client:"h5",logDelta:true},autoConnect:false,reconnectionDelayMax:2500})
export const chat=createRoomChat(socket,snap,offline)
let solo:Room|null=null, toastTimer:number,serial=0
let auth:{token:string,code:string}|null=null
try{
  const saved=JSON.parse(tabStore.getItem('auth')||'null')
  if(typeof saved?.code==='string'&&/^\d{6}$/.test(saved.code)&&typeof saved.token==='string'&&/^[a-f0-9]{48}$/.test(saved.token))
    auth={code:saved.code,token:saved.token}
  else if(saved!=null)tabStore.removeItem('auth')
}catch{tabStore.removeItem('auth')}
let warnedAboutSave=false
function localSave(){
  preferencesStore.setItem('sailor',name.value);preferencesStore.setItem('avatar',String(avatar.value))
  preferencesStore.setItem('standardHero',String(general.value))
  preferencesStore.setItem('size',String(size.value))
}
watch([name,avatar,size,general],localSave,{immediate:true})
function clearInvite(){
  if(location.search)history.replaceState(null,'',location.pathname)
}
export function toast(s:string){
  message.value=s;clearTimeout(toastTimer)
  toastTimer=window.setTimeout(()=>message.value='',3200)
}
let timer:number
function updateSolo(){
  if(!solo)return
  set(snapshot(solo,0))
  if(!tabStore.setItem('training',JSON.stringify(solo))&&!warnedAboutSave){
    warnedAboutSave=true
    toast('浏览器无法保存演练进度，刷新后需重新开局')
  }
  clearTimeout(timer)
  if(solo.phase==='classic'&&solo.deadline){
    timer=window.setTimeout(()=>{
      if(!solo)return
      expire(solo)
      updateSolo()
    },Math.max(1,solo.deadline-Date.now()))
  }
}
function set(s:Snap){
  const old=snap.value
  if(old?.code&&old.code===s.code&&old.phase==='lobby'&&s.phase==='lobby'&&JSON.stringify(old.roster)!==JSON.stringify(s.roster)){
    toast(s.me===s.host?'已更新本房间武将池':'房主已调整武将池，请重新准备')
  }
  if(old?.code&&old.code===s.code&&old.phase==='lobby'&&s.phase==='lobby'&&old.allowHeroPick!==s.allowHeroPick){
    const prompt=s.me!==s.host&&old.people[old.me].ready?'，请重新准备':''
    toast((s.allowHeroPick?'已开启自选武将':'本局改为随机分配武将')+prompt)
  }
  if(old?.code===s.code&&s.phase==='lobby'&&old.phase==='lobby'&&old.difficulty!==s.difficulty)
    toast('人机难度已更新为'+levels[s.difficulty??'normal']+'，请重新准备')
  if(old?.key!==s.key||old?.code!==s.code){
    const manage=modal.value==='manage'&&s.phase==='lobby'&&s.me===s.host&&old?.code===s.code&&old.difficulty!==s.difficulty
    const leaving=modal.value==='leave'&&old?.code===s.code&&old.phase===s.phase&&['classic','draft'].includes(s.phase)
    if(!manage&&!leaving&&(!old||old.phase!==s.phase||s.phase!=='classic'||!['guide','heroes','log'].includes(modal.value)))modal.value=''
  }
  if(s.classic&&s.logFrom!=null){
    if(!old?.classic||old.code!==s.code||old.me!==s.me||old.classic.started!==s.classic.started||old.classic.log.length!==s.logFrom){
      offline.value=true;socket.disconnect().connect();return
    }
    s.classic.log=old.classic.log.concat(s.classic.log)
  }
  delta.value=s.now-Date.now()
  snap.value=s
}
function reset(keepChatPrefs=false){
  if(!keepChatPrefs)chat.forgetPrefs()
  account.value=null
  spectator=observing.value=null;joinPass.value=createPass.value=''
  clearTimeout(timer);auth=solo=null; busy.value=offline.value=false
  tabStore.removeItem('auth');tabStore.removeItem('training')
  socket.disconnect();snap.value=null;modal.value='';clearInvite();void loadAccount()
}
type Reply={ok:boolean,error?:string,token?:string,code?:string}
async function request(payload:object){
  const result=await socket.timeout(6000).emitWithAck('request',payload) as Reply
  if(!result.ok)throw new Error(result.error)
  return result
}
socket.on('sync',set)
socket.on('observe',(board:PublicBoard)=>{observing.value=board;modal.value='';offline.value=false})
socket.on('closed',()=>{reset();toast('房间已关闭')})
socket.on('removed',()=>{reset();toast('房主已将你移出房间')})
socket.on('replaced',()=>{reset();toast('席位已在其他页面恢复')})
socket.on('disconnect',()=>{if(auth||spectator)offline.value=true})
socket.on('connect',async()=>{
  if(spectator){
    try{await request({op:'watch',...spectator})}
    catch{reset();toast('观战连接已结束，请重新进入')}
    return
  }
  if(!auth)return
  const session=auth
  try{await request({op:'resume',...session});if(auth===session)offline.value=false}
  catch(e){
    if(auth!==session)return
    const reason=e instanceof Error?e.message:''
    if(/已过期|已关闭|不存在/.test(reason)){reset();toast('房间或席位已失效，可在我的战绩中查看其他席位');return}
    // Preserve the seat on transient Wi-Fi loss, including a lost resume acknowledgement.
    offline.value=true
    window.setTimeout(()=>{if(auth===session&&offline.value)socket.disconnect().connect()},1500)
  }
})
export async function enter(op:'create'|'join'|'recover'|'watch',roomCode?:string,continueOnly=false){
  if(busy.value||auth||solo||spectator)return
  if(op==='create'&&!checkPool())return
  message.value=''
  busy.value=true
  try{
    await deviceRequest('POST')
    socket.connect()
    const password=op==='create'?createPass.value:op==='recover'?'':joinPass.value
    const res=await request({op,continueOnly,password,variant:variant.value,difficulty:difficulty.value,size:size.value,name:name.value,avatar:avatar.value,code:roomCode??code.value.trim(),
      ...(op==='create'&&variant.value==='classic'?{allowHeroPick:allowHeroPick.value,roster:roster.value}:{})})
    createPass.value=joinPass.value=''
    if(op==='watch'){spectator={code:res.code!,password};clearInvite();return}
    auth={token:res.token!,code:res.code!}
    if(!tabStore.setItem('auth',JSON.stringify(auth)))toast('刷新后请从我的战绩回座')
    clearInvite()
  }catch(e){
    if(!auth){socket.disconnect();snap.value=observing.value=null;void loadAccount()}
    toast(e instanceof Error&&e.message!=='operation has timed out'?e.message:'房间服务连接超时')
  }finally{busy.value=false}
}
export async function stepAway(){
  const session=auth
  if(!session||!snap.value?.code||!['classic','draft'].includes(snap.value.phase)||busy.value||offline.value||!socket.connected)return
  busy.value=true
  try{
    // The live socket may outlast its browser cookie. Verify recovery before clearing tab auth.
    const profile:{player:Account|null}|null=await deviceRequest('GET').catch(()=>null)
    if(auth!==session||offline.value||!socket.connected||modal.value!=='leave')return
    if(!profile){toast('暂时无法核对席位，请稍后重试');return}
    if(!profile.player?.rooms.some(r=>r.code===session.code&&r.online)){
      toast('当前浏览器无法回座，已保留连接。请检查 Cookie 设置')
      return
    }
    await request({op:'away'})
    if(auth!==session)return
    reset(true)
    toast('席位已保留，可从首页继续对局')
  }catch{
    if(auth===session){
      toast('未收到暂离确认，正在核对席位')
      offline.value=true
      socket.disconnect().connect()
    }
  }finally{busy.value=false}
}
export async function leave(){
  if(busy.value)return
  if(!auth){reset();return}
  if(!socket.connected||offline.value){toast('尚未退出，席位保留。请在重连后确认离开');return}
  busy.value=true
  try{await request({op:'leave',phase:snap.value?.phase});reset()}
  catch{
    toast('未收到退出确认，正在核对席位')
    if(auth){offline.value=true;socket.disconnect().connect()}
  }finally{busy.value=false}
}
export async function kick(seat:number,key:number){
  if(busy.value||offline.value)return
  busy.value=true
  try{await request({op:'kick',seat,key});modal.value=''}
  catch{toast('未能移出玩家，请重新核对席位')}
  finally{busy.value=false}
}
export async function act(type:Intent['type'],data:Partial<Intent>={}){
  if(busy.value||offline.value)return
  const a:Intent={id:Date.now()+'-'+(++serial),type,key:solo?.key??snap.value!.key,...data}
  busy.value=true
  try{
    if(solo){
      command(solo,0,a)
      updateSolo()
    }else await request({op:'play',action:a})
  }catch(e){
    if(e instanceof Error&&e.message!=='operation has timed out')toast(e.message)
    else{toast('正在重新同步');socket.disconnect().connect()}
  }finally{busy.value=false}
}
export function practice(showcase=false){
  if(busy.value||auth||solo||spectator)return
  if(variant.value==='nation'&&(size.value<4||size.value>8))variant.value='classic'
  if(!showcase&&!checkPool())return
  if(!showcase&&variant.value==='classic'&&!candidates(roster.value,size.value).includes(general.value)){
    applyPool(roster.value)
    toast('原武将不符合当前人数限制，已更新候选')
  }
  const draft=variant.value==='classic'&&size.value>=4&&!fixedPractice.value
  solo=room('',size.value,name.value,showcase?'classic':variant.value,showcase?11:draft?undefined:variant.value==='nation'&&!heroIds.includes(general.value)?11:general.value)
  if(!showcase&&variant.value==='classic')solo.roster=readPool(roster.value,size.value)
  solo.difficulty=difficulty.value
  solo.showcase=showcase
  clearInvite();act('start')
  if(showcase&&solo.classic){
    const opener=solo.classic.wait?.opts.find(o=>o.label==='五谷丰登')
    if(opener)act('classic',{action:{id:opener.id}})
  }
}
export function restore(){
  if(auth){offline.value=true;socket.connect();return}
  void loadAccount()
  const saved=tabStore.getItem('training')
  if(saved&&!invite)try{
    const restored=JSON.parse(saved)
    if(restored?.code!==''||!['classic','nation'].includes(restored.variant)||
      !Number.isInteger(restored.size)||restored.size<2||restored.size>12||
      !Array.isArray(restored.people)||restored.people.length!==restored.size||restored.people[0]?.bot!==false||
      !Array.isArray(restored.receipts)||!Number.isInteger(restored.key)||
      !(restored.phase==='draft'?restored.selection&&restored.people[0].offers?.length:
        ['classic','end'].includes(restored.phase)&&restored.classic?.ps?.length===restored.size&&
        (restored.phase==='classic'?restored.classic.wait:restored.classic.winner))){
      tabStore.removeItem('training')
      toast('演练存档不完整，请重新开局')
      return
    }
    solo=restored;updateSolo()
  }catch{reset()}
  if(!solo&&!invite&&new URLSearchParams(location.search).get('demo')==='harvest')practice(true)
}
