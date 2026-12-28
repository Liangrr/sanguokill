import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {io} from 'socket.io-client'
import {service} from '../server/service.ts'
import {RoomChat} from '../server/chat.ts'
import {room,guest,command} from '../shared/room.ts'
import {CHAT_HISTORY,CHAT_WINDOW,CHAT_LENGTH} from '../shared/chat.ts'
import {autoClassic,classicView,classicMove} from '../shared/classic.ts'

function setup(){
  const r=room('123456',2,'甲')
  r.people.push({...guest('乙'),ready:true})
  const rec={r,keys:['secretA','secretB'],players:['privateA','privateB']}
  const chat=new RoomChat()
  chat.sync(rec)
  const send=(i,id,text,now=0)=>chat.send(rec,i,{channel:chat.channel,id:String(id),text},now)
  return {rec,r,chat,send}
}

test('聊天只接收文本，清理不可见字符，按玩家限频，重复包不重复投递，历史上限 100 条',()=>{
  const {chat,send}=setup()
  for(const v of [null,{},1,'  ','\n\u200b\u202e','超'.repeat(CHAT_LENGTH+1)])assert.throws(()=>send(0,1,v))
  const first=send(0,1,'  甲\n乙\u202e\x00 ')
  assert.equal(first.text,'甲 乙')
  assert.equal(send(0,1,'重复'),undefined)
  send(0,2,'👍'.repeat(CHAT_LENGTH));send(0,3,'开战！')
  assert.throws(()=>send(0,4,'过快',CHAT_WINDOW-1),/过快/)
  send(1,1,'不同发言人')
  for(let n=4;n<110;n++)send(0,n,'第'+n+'条',n*CHAT_WINDOW)
  assert.equal(chat.history.length,CHAT_HISTORY)
  assert.equal(chat.history.at(-1).text,'第109条')
  assert.deepEqual(chat.history.map(l=>l.seq),Array.from({length:100},(_,i)=>11+i))
})
test('阵亡席只读，结算后可再次发言。聊天不改变手牌、操作序号、期限或战报',()=>{
  const {chat,r,send}=setup()
  command(r,0,{type:'start',key:r.key,id:'start'})
  const d=r.classic
  const actor=d.wait.i,view=classicView(d,actor),move=autoClassic(view)
  const before=structuredClone(r)
  send(actor,1,'战中聊天')
  assert.deepEqual(before,r)
  classicMove(d,actor,move)
  d.ps[0].dead=true
  assert.throws(()=>send(0,2,'阵亡发言'),/阵亡/)
  send(1,2,'存活发言')
  r.phase='end'
  send(0,3,'结算发言')
  r.people[1].bot=true
  assert.throws(()=>send(1,4,'电脑代发'))
  assert.equal(chat.history.length,3)
  assert.ok(!JSON.stringify(r).includes('战中聊天'))
})
test('同名换座和换令牌后保留屏蔽标识及限频，换人不沿用',()=>{
  const {rec,r,chat,send}=setup()
  r.people[1].name='甲'
  const sender=send(0,1,'甲').from
  send(0,2,'乙');send(0,3,'丙')
  for(const list of [r.people,rec.keys,rec.players])list.reverse()
  rec.keys[1]='rotated'
  chat.sync(rec)
  assert.equal(chat.members[1],sender)
  assert.throws(()=>send(1,4,'换座后限频'),/过快/)
  rec.players[1]='someoneElse'
  chat.sync(rec)
  assert.notEqual(send(1,5,'新用户').from,sender)
  assert.doesNotMatch(JSON.stringify(chat.history),/secret|private|rotated|someoneElse/)
})

test('独立 Socket 房间隔离，拒绝伪造、被顶替、被移出与离房连接，重连可恢复消息',async()=>{
  const http=createServer(),app=service(http,':memory:')
  http.listen(0,'127.0.0.1');await once(http,'listening')
  const url='http://127.0.0.1:'+http.address().port
  const peers=[]
  function client(){
    const socket=io(url,{forceNew:true,transports:['websocket'],reconnection:false})
    const emit=(event,data)=>socket.timeout(2600).emitWithAck(event,data)
    const c={socket,lines:[],syncCount:0,request:data=>emit('request',data),
      send:(id,text,extra={})=>emit('chat:send',{channel:c.channel,id,text,...extra})}
    socket.on('sync',s=>{c.s=s;c.syncCount++})
    socket.on('chat:sync',state=>{c.channel=state.channel;c.members=state.members;if(state.history)c.lines=state.history})
    socket.on('chat:line',event=>c.lines.push(event.line))
    peers.push(c)
    return c
  }
  try{
    const host=client(),guest=client(),other=client(),swap=client()
    const {code}=await host.request({op:'create',size:2,name:'房主'})
    const {token}=await guest.request({op:'join',code,name:'乙'})
    await other.request({op:'create',size:2,name:'外房'})
    assert.equal((await swap.send('x','旁听',{channel:host.channel})).ok,false)
    assert.equal((await other.send('x','跨房',{channel:host.channel})).ok,false)
    const n=host.syncCount,prior=host.s.key
    const delivered=once(host.socket,'chat:line')
    assert.ok((await guest.send('a','同房文字',{from:host.members[0],seat:0,name:'房主',code:other.s.code,hero:11})).ok)
    await delivered
    const line=host.lines[0]
    assert.equal(line.from,guest.members[1])
    assert.equal(line.name,'乙')
    assert.equal(line.seat,1)
    assert.equal(line.hero,undefined)
    assert.equal(host.syncCount,n)
    assert.equal(host.s.key,prior)
    assert.deepEqual(other.lines,[])
    assert.ok((await swap.request({op:'resume',code,token})).ok)
    assert.deepEqual(swap.lines,[line])
    assert.equal((await guest.send('b','旧连接')).ok,false)
    assert.ok((await host.request({op:'kick',key:host.s.key,seat:1})).ok)
    assert.equal((await swap.send('b','移出后')).ok,false)
    assert.ok((await host.request({op:'leave'})).ok)
    assert.equal((await host.send('c','离房后')).ok,false)
    await host.request({op:'create',size:2,name:'新房主'})
    assert.deepEqual(host.lines,[])
    assert.notEqual(host.channel,swap.channel)
  }finally{
    for(const c of peers)c.socket.close()
    await app.close()
  }
})
