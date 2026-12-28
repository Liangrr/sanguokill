import {Server} from 'socket.io'
import type {Server as HttpServer,IncomingMessage} from 'node:http'
import {randomBytes,randomInt} from 'node:crypto'
import {digest,openStore,protect} from './storage.ts'
import type {RecordRoom} from './storage.ts'
import {check} from '../shared/validation.ts'
import {heroIds} from '../shared/book.ts'
import {room,snapshot,command,guest,expire,convertToBot,dealOffers} from '../shared/room.ts'
import type {Intent,Variant} from '../shared/room.ts'
import {RoomChat} from './chat.ts'
import type {ChatSend,ChatReply,ChatState} from '../shared/chat.ts'

type Request={seat?:number,key?:number,difficulty?:Intent['difficulty'],allowHeroPick?:boolean,variant?:Variant,op:'kick'|'create'|'join'|'resume'|'recover'|'leave'|'play',size:number,name:string,avatar?:number,code:string,token:string,action:Intent}
export const makeToken=()=>randomBytes(24).toString('hex')
export function device(req:IncomingMessage,port=req.socket.localPort){
  const name='sgs_guest_'+port
  const value=req.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='))?.slice(name.length+1)
  return {name,key:value&&/^[a-f0-9]{48}$/.test(value)?digest(value):''}
}
function playerName(v:unknown){
  check(typeof v==='string','昵称无效')
  const n=v.trim().replace(/[\u0000-\u001f\u007f-\u009f]/g,'')
  check(n.length>0&&Array.from(n).length<=10,'昵称需要 1 至 10 个字')
  return n
}
export function service(server:HttpServer,path:string){
  const store=openStore(path)
  const live=new Map<string,RecordRoom>()
  const chats=new Map<string,RoomChat>()
  const links=new Map<string,string>(),away=new Map<string,number>()
  const io=new Server(server,{maxHttpBufferSize:8192,serveClient:false,allowRequest(req,accept){
    const origin=req.headers.origin
    try {accept(null,!origin||new URL(origin).host===req.headers.host)}catch{accept('Origin',false)}
  }})
  for(const rec of store.rooms){
    const {r}=rec
    if(r.variant!=='classic'&&r.variant!=='nation')continue
    protect(rec)
    dealOffers(r)
    r.people.forEach((p,i)=>{if(!p.bot){p.online=false;away.set(rec.keys[i],Date.now())}})
    live.set(r.code,rec)
  }
  function save(rec:RecordRoom){
    rec.updated=Date.now()
    store.save(rec)
    broadcast(rec)
  }
  function broadcast(rec:RecordRoom){
    const {r,keys}=rec
    live.set(r.code,rec)
    if(!chats.has(r.code))chats.set(r.code,new RoomChat())
    const chat=chats.get(r.code)!
    chat.sync(rec)
    const roster=chat.members.join(',')
    keys.forEach((t,i)=>{
      const id=t&&links.get(t)
      const socket=id?io.sockets.sockets.get(id):undefined
      if(!socket)return
      const cursor=socket.data.cursor
      const from=r.classic&&socket.handshake.auth?.logDelta===true&&cursor?.match===r.classic.started&&cursor?.code===r.code&&cursor?.seat===i&&cursor.count<=r.classic.log.length?cursor.count:undefined
      socket.emit('sync',snapshot(r,i,from))
      if(socket.data.roster!==roster){
        const update:ChatState={code:r.code,channel:chat.channel,members:chat.members}
        if(socket.data.roster==null)update.history=chat.history
        socket.emit('chat:sync',update)
        socket.data.roster=roster
      }
      socket.data.cursor=r.classic?{match:r.classic.started,code:r.code,seat:i,count:r.classic.log.length}:undefined
    })
  }
  function expireIfDue(rec:RecordRoom,now=Date.now()){
    if(!rec.r.deadline||rec.r.deadline>now)return rec
    const next=structuredClone(rec)
    if(!expire(next.r,now))return rec
    save(next)
    return next
  }
  function destroy(rec:RecordRoom,left?:number){
    store.remove(rec.r.code,rec.gameId,left);live.delete(rec.r.code)
    chats.delete(rec.r.code)
    rec.keys.forEach(t=>{links.delete(t);away.delete(t)})
  }
  function remove(current:RecordRoom,i:number){
    const rec=structuredClone(current)
    const {r,keys}=rec,oldHost=keys[r.host],oldKey=keys[i]
    if(r.phase==='lobby'||r.phase==='end'){
      if(r.phase==='lobby'){keys.splice(i,1);rec.players?.splice(i,1);r.people.splice(i,1)}
      else{keys[i]='';r.people[i].bot=true;r.people[i].online=false}
    }else{keys[i]='';convertToBot(r,i)}
    if(!keys.some(Boolean))return destroy(current,r.phase==='classic'?i:undefined)
    r.host=keys.indexOf(oldHost)
    if(r.host<0)r.host=keys.findIndex((k,j)=>!!k&&r.people[j].online)
    if(r.host<0)r.host=keys.findIndex(Boolean)
    if(r.phase==='lobby')r.key++
    save(rec)
    links.delete(oldKey);away.delete(oldKey)
  }
  const timer=setInterval(()=>{
    const now=Date.now()
    for(const rec of live.values()){
      try{
        const {r,keys}=rec
        if(!r.people.some(p=>p.online&&!p.bot)&&now-rec.updated>6*3600000){destroy(rec);continue}
        if(r.phase==='lobby'||r.phase==='end'){
          const i=keys.findIndex(t=>t&&away.has(t)&&now-away.get(t)!>90000)
          if(i!==-1){remove(rec,i);continue}
        }
        expireIfDue(rec,now)
      }catch{console.error('房间定时结算失败，请检查存储与服务状态')}
    }
  },250)
  io.on('connection',socket=>{
    // Polling can release the original HTTP socket before the namespace connects.
    const endpoint=server.address()
    const deviceKey=device(socket.request,typeof endpoint==='object'&&endpoint?endpoint.port:undefined).key
    const guestKey=deviceKey||digest(makeToken())
    let token='',code='',count=0,last=0
    function leave(){
      const rec=live.get(code)
      if(rec&&links.get(token)===socket.id){
        const i=rec.keys.indexOf(token)
        if(i>=0)remove(rec,i)
      }
      token=code=''
    }
    // Never pass chat through command/save. A message must not reset selections,
    // advance a deadline, refresh the room TTL or enter a match report.
    socket.on('chat:send',(input:ChatSend,ack:(reply:ChatReply)=>void)=>{
      if(typeof ack!=='function')return
      try{
        const rec=live.get(code),chat=chats.get(code)
        check(rec&&chat&&token&&links.get(token)===socket.id,'请重新进入房间')
        const line=chat.send(rec,rec.keys.indexOf(token),input)
        if(line)for(const key of rec.keys){
          const id=key&&links.get(key)
          if(id)io.sockets.sockets.get(id)?.emit('chat:line',{channel:chat.channel,line})
        }
        ack({ok:true})
      }catch(e){ack({ok:false,error:e instanceof Error?e.message:'消息发送失败'})}
    })
    socket.on('request',(obj:Request,ack:(data:unknown)=>void)=>{
      if(typeof ack!=='function')return
      try{
        if(Date.now()-last>1000){count=0;last=Date.now()}
        check(++count<=24,'操作过快')
        check(obj&&typeof obj.op==='string','请求无效')
        if(obj.op==='leave'){leave();return ack({ok:true})}
        if(obj.op==='kick'){
          const rec=live.get(code),j=obj.seat
          check(rec&&links.get(token)===socket.id&&rec.r.phase==='lobby'&&rec.keys[rec.r.host]===token&&rec.r.key===obj.key,'只能由房主在等待时移除玩家')
          check(j!=null&&Number.isInteger(j)&&j!==rec.r.host&&rec.keys[j],'席位无效')
          const removed=links.get(rec.keys[j])
          remove(rec,j)
          if(removed)io.to(removed).emit('removed')
          return ack({ok:true})
        }
        if(obj.op==='play'){
          const current=live.get(code)
          check(current&&links.get(token)===socket.id,'请重新进入房间')
          const copy=structuredClone(expireIfDue(current))
          const i=copy.keys.indexOf(token)
          const oldKey=copy.r.key
          command(copy.r,i,obj.action)
          if(obj.action.type==='swap'&&copy.r.key!==oldKey){
            const a=obj.action.seat!,b=obj.action.other!
            for(const list of [copy.keys,copy.players!])[list[a],list[b]]=[list[b],list[a]]
          }
          if(copy.r.phase==='lobby'&&current.r.phase==='end'){
            copy.r.people=copy.r.people.filter((_,j)=>!!copy.keys[j])
            copy.players=copy.players?.filter((_,j)=>!!copy.keys[j])
            copy.keys=copy.keys.filter(Boolean);copy.r.host=copy.keys.indexOf(token)
          }
          save(copy);return ack({ok:true})
        }
        check(!token,'已经在房间中')
        let rec:RecordRoom,raw=makeToken(),oldKey=''
        let registration:Parameters<typeof store.save>[1]
        const account=store.player(guestKey)
        if(obj.op==='create'||obj.op==='join'){
          check(deviceKey||socket.handshake.auth?.client!=='h5','需允许本站使用 Cookie 才能记录联机席位')
          const name=playerName(obj.name)
          if(obj.op==='create'){
            check(live.size<300,'房间已满，请稍后再试')
            let id:string
            do{id=String(randomInt(100000,1000000))}while(live.has(id))
            rec={r:room(id,obj.size,name,obj.variant),keys:[],hashed:true,players:[],updated:Date.now()}
            if(rec.r.variant==='classic'&&obj.allowHeroPick!==undefined){
              check(typeof obj.allowHeroPick==='boolean','选将设置无效')
              rec.r.allowHeroPick=obj.allowHeroPick
            }
          }else{
            const target=live.get(obj.code)
            check(target,'房间不存在或已关闭')
            check(!account||!target.players?.some((id,i)=>id===account.id&&target.keys[i]),'已经入席，请从我的战绩回座')
            check(target.r.phase==='lobby','房间已开战')
            check(target.r.people.length<target.r.size,'房间已满')
            rec=structuredClone(target)
            rec.r.people.push(guest(name));rec.r.key++
          }
          if(obj.op==='create'&&obj.difficulty&&['easy','normal','hard'].includes(obj.difficulty))rec.r.difficulty=obj.difficulty
          dealOffers(rec.r)
          const avatar=obj.avatar!=null&&heroIds.includes(obj.avatar)?obj.avatar:0
          registration={seat:rec.keys.length,digest:guestKey,name,avatar}
          rec.keys.push(digest(raw))
        }else{
          check(obj.op==='resume'||obj.op==='recover','请求无效')
          const target=live.get(obj.code)
          check(target,'房间不存在或已关闭')
          rec=structuredClone(target)
          const i=obj.op==='recover'
            ?(account?rec.players!.indexOf(account.id):-1)
            :(typeof obj.token==='string'&&obj.token?rec.keys.indexOf(digest(obj.token)):-1)
          check(i>=0&&rec.keys[i]&&!rec.r.people[i].bot,'席位已过期，请重新加入')
          oldKey=rec.keys[i]
          if(obj.op==='resume')raw=obj.token
          else rec.keys[i]=digest(raw)
          rec.r.people[i].online=true
          if(rec.players?.[i])store.seen(rec.players[i]!)
          expire(rec.r)
        }
        // Commit the seat before displacing an earlier connection.
        rec.updated=Date.now()
        store.save(rec,registration)
        delete socket.data.cursor
        delete socket.data.roster
        const prev=oldKey&&links.get(oldKey)
        if(prev&&prev!==socket.id)io.to(prev).emit('replaced')
        if(oldKey){links.delete(oldKey);away.delete(oldKey)}
        token=digest(raw);code=rec.r.code
        links.set(token,socket.id)
        broadcast(rec)
        ack({ok:true,token:raw,code})
      }catch(e){
        const badStore=e instanceof Error&&'code' in e&&String(e.code).includes('SQLITE')
        ack({ok:false,error:badStore?'存档异常，请稍后重试':e instanceof Error?e.message:'操作失败'})
      }
    })
    socket.on('disconnect',()=>{
      if(!token||links.get(token)!==socket.id)return
      links.delete(token);away.set(token,Date.now())
      const rec=live.get(code)
      if(rec){
        const i=rec.keys.indexOf(token)
        if(i>=0){
          rec.r.people[i].online=false
          try{save(rec)}catch{console.error('无法保存离线状态')}
        }
      }
    })
  })
  function profile(key:string){
    const p=store.profile(key)
    if(!p)return null
    const rooms=[...live.values()].flatMap(({r,players,keys})=>{
      const i=players?.indexOf(p.id)??-1
      return i>=0&&keys[i]?[{code:r.code,phase:r.phase,size:r.size,online:r.people[i].online}]:[]
    })
    return {...p,rooms}
  }
  function summary(search:string,page:number){
    const online=new Set<string>()
    const rooms=[...live.values()].map(({r,players,updated})=>{
      const seats=r.people.filter(p=>!p.bot)
      players?.forEach((id,i)=>{if(id&&r.people[i]?.online&&!r.people[i].bot)online.add(id)})
      return {code:r.code,phase:r.phase,size:r.size,humans:seats.length,online:seats.filter(p=>p.online).length,updated}
    })
    return {...store.summary(search,page),rooms,online:online.size}
  }
  return {io,profile,summary,report:store.report,health:store.health,backup:store.backup,close:async()=>{clearInterval(timer);await io.close();store.close()}}
}
