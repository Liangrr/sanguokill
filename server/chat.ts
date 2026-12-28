import {randomBytes} from 'node:crypto'
import {check} from '../shared/validation.ts'
import {CHAT_BURST,CHAT_WINDOW,CHAT_HISTORY,cleanChat,chatProblem} from '../shared/chat.ts'
import type {ChatLine,ChatSend} from '../shared/chat.ts'
import type {RecordRoom} from './storage.ts'

const publicId=()=>randomBytes(10).toString('hex')
type Member={id:string,times:number[],recent:Set<string>}

// One instance per live room, deliberately kept outside the saved room object.
export class RoomChat{
  readonly channel=publicId()
  readonly history:ChatLine[]=[]
  private people=new Map<string,Member>()
  private seq=0
  members:string[]=[]

  // Tokens can rotate on recovery. Keep mute targets and rate limits attached to the player.
  sync({r,keys,players}:RecordRoom){
    const current=new Set<string>()
    this.members=r.people.map((seat,i)=>{
      if(seat.bot||!keys[i])return ''
      const identity=players?.[i]||keys[i]
      current.add(identity)
      if(!this.people.has(identity))this.people.set(identity,{id:publicId(),times:[],recent:new Set()})
      return this.people.get(identity)!.id
    })
    for(const [key,user] of this.people){
      if(!current.has(key)&&!this.history.some(line=>line.from===user.id))this.people.delete(key)
    }
  }

  send({r,players,keys}:RecordRoom,i:number,input:ChatSend,now=Date.now()){
    const seat=r.people[i],user=this.people.get(players?.[i]||keys[i])
    check(user&&seat?.online&&!seat.bot&&user.id===this.members[i],'请重新进入房间')
    check(input&&input.channel===this.channel,'房间已变更，请重新进入')
    check(typeof input.id==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(input.id),'消息编号无效')
    if(user.recent.has(input.id))return
    check(r.phase!=='classic'||r.classic?.ps[i]?.dead===false,'阵亡后仅可查看，结算后恢复发言')
    check(typeof input.text==='string','消息内容无效')
    const text=cleanChat(input.text),problem=chatProblem(text)
    check(!problem,problem)
    user.times=user.times.filter(t=>now-t<CHAT_WINDOW)
    check(user.times.length<CHAT_BURST,'发言过快，请稍后再发')
    user.times.push(now)
    user.recent.add(input.id)
    if(user.recent.size>CHAT_HISTORY)user.recent.delete(user.recent.values().next().value!)
    const line:ChatLine={seq:++this.seq,from:user.id,seat:i,name:seat.name,hero:r.classic?.ps[i].hero,at:now,text}
    this.history.push(line)
    if(this.history.length>CHAT_HISTORY)this.history.shift()
    return line
  }
}
