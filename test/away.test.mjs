import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {io} from 'socket.io-client'
import {service,makeToken} from '../server/service.ts'
import {digest} from '../server/storage.ts'

async function scenario(run){
  const http=createServer(),app=service(http,':memory:'),sockets=[]
  http.listen(0,'127.0.0.1')
  await once(http,'listening')
  const port=http.address().port
  function connect(cookie=makeToken()){
    const socket=io('http://127.0.0.1:'+port,{forceNew:true,transports:['websocket'],reconnection:false,extraHeaders:{cookie:'sgs_guest_'+port+'='+cookie}})
    sockets.push(socket)
    const c={cookie,socket,profile:()=>app.profile(digest(cookie)),send:obj=>socket.timeout(3500).emitWithAck('request',obj)}
    socket.on('sync',s=>c.s=s)
    c.play=type=>c.send({op:'play',action:{type,id:makeToken(),key:c.s.key}})
    return c
  }
  try{await run(connect,app)}finally{sockets.forEach(s=>s.close());await app.close()}
}
function waitFor(c,condition){
  if(condition(c.s))return Promise.resolve(c.s)
  return new Promise((resolve,reject)=>{
    function sync(s){
      if(!condition(s))return
      clearTimeout(timer);c.socket.off('sync',sync);resolve(s)
    }
    const timer=setTimeout(()=>{c.socket.off('sync',sync);reject(new Error('未收到房间状态'))},4600)
    c.socket.on('sync',sync)
  })
}
const create={op:'create',name:'甲',size:2}
const away={op:'away'}
const recover=code=>({op:'recover',code,continueOnly:true})
async function pair(connect){
  const h=connect(),g=connect()
  const {code}=await h.send(create)
  assert.ok((await g.send({op:'join',code,name:'乙'})).ok)
  assert.ok((await g.play('ready')).ok)
  await waitFor(h,s=>s.people[1]?.ready)
  assert.ok((await h.play('start')).ok)
  await waitFor(g,s=>s.phase==='classic')
  const [actor,peer]=h.s.classic.actor===0?[h,g]:[g,h]
  return {code,actor,peer}
}
test('暂离只适用于选将和对战，旁观者及已脱离连接不能操作',()=>scenario(async connect=>{
  const h=connect(),watcher=connect()
  const {code}=await h.send({...create,size:5})
  assert.equal((await h.send(away)).ok,false)
  assert.ok((await watcher.send({op:'watch',code})).ok)
  assert.ok((await h.play('start')).ok)
  assert.equal(h.s.phase,'draft')
  assert.equal((await watcher.send(away)).ok,false)
  assert.equal((await h.send({op:'leave',phase:'lobby'})).ok,false)
  const {selection,draft,key}=h.s
  assert.ok((await h.send(away)).ok)
  assert.equal((await h.send(away)).ok,false)
  assert.equal((await h.play('choose')).ok,false)
  assert.equal((await h.socket.timeout(2000).emitWithAck('chat:send',{text:'测试'})).ok,false)
  assert.equal(h.profile().rooms[0].paused,true)
  assert.equal((await connect().send(recover(code))).ok,false)
  const back=connect(h.cookie)
  assert.ok((await back.send(recover(code))).ok)
  assert.equal(back.s.key,key)
  assert.deepEqual(back.s.selection,selection)
  assert.deepEqual(back.s.draft,draft)
  assert.equal(back.s.host,back.s.me)
}))
test('主动暂离后仅临时托管，在线同伴继续对战，旧页面不能抢回席位',()=>scenario(async connect=>{
  const {code,actor,peer}=await pair(connect)
  const {me,key,classic}=actor.s
  assert.ok((await actor.send(away)).ok)
  const s=await waitFor(peer,s=>!s.people[me].online)
  assert.equal(s.people[me].bot,false)
  assert.ok(s.deadline>0&&s.deadline<=s.now+1200)
  assert.equal(actor.profile().rooms[0].paused,false)
  await waitFor(peer,s=>s.key>key)
  assert.equal(actor.s.key,key)
  const back=connect(actor.cookie)
  assert.ok((await back.send(recover(code))).ok)
  assert.equal(back.s.me,me)
  assert.equal(back.s.classic.started,classic.started)
  assert.ok(back.s.key>key)
  assert.equal(back.profile().departures,0)
  const other=connect(actor.cookie)
  assert.equal((await other.send(recover(code))).ok,false)
  assert.ok((await back.send({op:'leave',phase:'classic'})).ok)
  await waitFor(peer,s=>s.people[me].bot)
  assert.equal(back.profile().departures,1)
  assert.equal((await other.send({op:'recover',code})).ok,false)
}))
test('全员暂离暂停原时限，回座不重发手牌，丢失确认可用原凭据重连',()=>scenario(async connect=>{
  const {code,actor,peer}=await pair(connect)
  const {me,key,classic,deadline}=actor.s
  const before=Date.now()
  assert.ok((await actor.send(away)).ok)
  assert.ok((await peer.send(away)).ok)
  assert.ok(actor.profile().rooms[0].paused)
  assert.ok(peer.profile().rooms[0].paused)
  const back=connect(actor.cookie)
  const res=await back.send(recover(code))
  assert.ok(res.ok)
  assert.deepEqual(back.s.classic.hand,classic.hand)
  assert.equal(back.s.key,key)
  assert.equal(back.s.me,me)
  assert.ok(back.s.deadline>=deadline&&back.s.deadline<=deadline+Date.now()-before+5)
  assert.ok((await back.send(away)).ok)
  const replacement=connect(actor.cookie)
  assert.ok((await replacement.send({op:'resume',code,token:res.token})).ok)
  assert.equal(replacement.s.me,me)
  assert.deepEqual(replacement.s.classic.hand,classic.hand)
  assert.equal(replacement.profile().departures,0)
}))
test('网络断开保留正常宽限，回座恢复原截止时间',()=>scenario(async connect=>{
  const {code,actor,peer}=await pair(connect)
  const {me,deadline}=actor.s
  actor.socket.close()
  const s=await waitFor(peer,s=>!s.people[me].online)
  assert.ok(s.deadline-s.now>7000&&s.deadline-s.now<=10000)
  const back=connect(actor.cookie)
  assert.ok((await back.send(recover(code))).ok)
  assert.equal(back.s.deadline,deadline)
}))
