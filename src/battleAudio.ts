import {preferencesStore} from './browserStorage'
import {ref} from 'vue'
import {officers} from '../shared/book'
import type {TableEvent} from '../shared/classic'

export const battleSound=ref(preferencesStore.getItem('battleSound')==='1')
export const voice=ref(preferencesStore.getItem('skillVoice')==='1')
const skills=new Set(officers.flatMap(h=>h.skills.map(s=>s[0].split('（')[0])))
let ctx:AudioContext|undefined
export function unlock(){
  if(!battleSound.value||!window.AudioContext)return
  try{
    ctx??=new AudioContext()
    if(ctx.state==='suspended')void ctx.resume().catch(()=>{})
  }catch{battleSound.value=false}
}
// Short filtered blade swish, shield clang and impact. No background track.
function sound(guard=false){
  if(!ctx||ctx.state!=='running')return
  const a=ctx,t=a.currentTime,duration=guard ? .15 : .24
  const data=a.createBuffer(1,Math.floor(a.sampleRate*duration),a.sampleRate)
  const noise=data.getChannelData(0)
  for(let i=0;i<noise.length;i++)noise[i]=Math.random()*2-1
  const source=a.createBufferSource(),filter=a.createBiquadFilter(),gain=a.createGain()
  source.buffer=data
  filter.type='bandpass'
  filter.frequency.setValueAtTime(guard?5200:2400,t)
  filter.frequency.exponentialRampToValueAtTime(guard?2400:270,t+duration)
  gain.gain.setValueAtTime(.001,t)
  gain.gain.exponentialRampToValueAtTime(.32,t+.025)
  gain.gain.exponentialRampToValueAtTime(.001,t+duration)
  source.connect(filter).connect(gain).connect(a.destination)
  source.start()
  const body=a.createOscillator(),env=a.createGain()
  body.frequency.setValueAtTime(guard?1600:165,t)
  body.frequency.exponentialRampToValueAtTime(guard?1400:45,t+duration)
  env.gain.setValueAtTime(guard ? .035 : .11,t)
  env.gain.exponentialRampToValueAtTime(.0001,t+duration)
  body.connect(env).connect(a.destination)
  body.start();body.stop(t+duration)
}
export function toggleSound(){
  battleSound.value=!battleSound.value
  preferencesStore.setItem('battleSound',battleSound.value?'1':'0')
  unlock()
  if(battleSound.value)void ctx?.resume().then(()=>sound()).catch(()=>{})
}
const localVoice=()=>window.speechSynthesis?.getVoices().find(v=>v.localService&&/^zh[-_]CN/i.test(v.lang))
function speak(name:string){
  const v=localVoice()
  if(!v||window.speechSynthesis.speaking)return
  const utterance=new SpeechSynthesisUtterance(name)
  utterance.voice=v;utterance.lang=v.lang;utterance.rate=1.1
  window.speechSynthesis.speak(utterance)
}
export function toggleVoice(){
  if(!voice.value&&!localVoice())return false
  voice.value=!voice.value
  preferencesStore.setItem('skillVoice',voice.value?'1':'0')
  if(voice.value)speak('武将技能')
  return true
}
export function audioFor(events:TableEvent[]){
  if(document.hidden)return
  const names=events.map(e=>e.name.split(' · ')[0])
  if(battleSound.value){
    const hit=names.find(n=>['杀','火杀','雷杀','决斗','万箭齐发','南蛮入侵','打出闪','无懈可击'].includes(n))
    if(hit)sound(hit==='打出闪'||hit==='无懈可击')
  }
  if(voice.value){
    const skill=names.find(n=>skills.has(n))
    if(skill)speak(skill)
  }
}
