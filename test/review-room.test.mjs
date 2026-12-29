// Run each scenario in isolation so a failed action cannot contaminate the next review.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {io} from 'socket.io-client'
import {service,makeToken} from '../server/service.ts'
import {room,guest,command,snapshot,presence,expire,publicBoard,dealOffers} from '../shared/room.ts'
import {standardPool,poolIds} from '../shared/pool.ts'

let seq=0
const send=(r,i,type,data={},now=1000)=>command(r,i,{type,key:r.key,id:String(++seq),...data},now)
function lobby(n=8){
  const r=room('123456',n,'甲')
  r.roster=standardPool()
  r.allowHeroPick=false
  while(r.people.length<n)r.people.push(guest('乙'))
  for(let i=1;i<n;i++)send(r,i,'ready')
  return r
}
function live(n=8){
  const r=lobby(n)
  send(r,0,'start')
  return r
}
test('01 标准八人关闭自选时不出现选将数据',()=>{
  const r=live()
  for(const i of r.people.keys()){
    const v=snapshot(r,i)
    assert.ok(v.phase==='classic'&&!v.allowHeroPick&&!v.selection&&!v.draft&&v.pick==null)
  }
})
test('02 仅标准系列八人身份与发将互斥',()=>{
  for(let k=0;k<20;k++){
    const r=live(),ps=r.classic.ps
    assert.equal(new Set(ps.map(p=>p.hero)).size,8)
    assert.ok(ps.every(p=>poolIds(r.roster).includes(p.hero)))
    assert.deepEqual(ps.map(p=>p.role).sort(),['主公','忠臣','忠臣','反贼','反贼','反贼','反贼','内奸'].sort())
  }
})
test('03 普通座位只收到自己的手牌和已公开身份',()=>{
  const r=live()
  for(const i of r.people.keys()){
    const v=snapshot(r,i).classic
    assert.deepEqual(v.hand,r.classic.ps[i].hand)
    assert.ok(v.ps.every((p,j)=>!p.hand&&(!p.role||i===j||p.role==='主公')))
  }
})
test('04 旁观者快照不泄露暗将、手牌和操作',()=>{
  const v=publicBoard(live())
  assert.deepEqual(v.seats.map(p=>p.role).filter(Boolean),['主公'])
  assert.ok(v.seats.every(p=>!p.hand&&!p.opts&&!p.pick))
})
test('05 关闭自选同时拒绝房主和访客指定与换将',()=>{
  const r=lobby(3)
  for(const i of [0,1])for(const type of ['choose','redraw'])assert.throws(()=>send(r,i,type,{hero:0}))
})
test('06 不改变人数时不应取消其他人的准备',()=>{
  const r=lobby(),key=r.key
  send(r,0,'resize',{size:8})
  assert.ok(r.people.slice(1).every(p=>p.ready))
  assert.equal(r.key,key)
})
test('07 同一换座操作重发不应将原房主换回',()=>{
  const r=lobby(),key=r.key
  const swap={id:'same',seat:0,other:1,key}
  send(r,0,'swap',swap)
  send(r,1,'swap',swap)
  assert.equal(r.host,1)
  assert.equal(r.key,key+1)
})
test('08 换座后新玩家可使用前任用过的操作号',()=>{
  const r=lobby()
  send(r,1,'ready',{id:'p2'})
  send(r,0,'swap',{seat:1,other:2})
  send(r,1,'ready',{id:'p2'})
  assert.ok(r.people[1].ready)
})
test('09 转让房主清空准备并拒绝旧指令',()=>{
  const r=lobby(),key=r.key
  send(r,0,'transfer',{seat:3})
  assert.equal(r.host,3)
  assert.ok(!r.people.some(p=>p.ready))
  assert.throws(()=>send(r,0,'ready',{key}))
})
test('10 全员轮流离线两次只计真实暂停时长',()=>{
  const r=live(),a=r.classic.wait.i,deadline=r.deadline
  for(const t of [2000,7000]){
    for(const i of r.people.keys())presence(r,i,false,t)
    assert.ok(!expire(r,t+3000))
    presence(r,(a+1)%8,true,t+3000)
    presence(r,a,true,t+3500)
  }
  assert.equal(r.pausedMs,6000)
  assert.equal(r.deadline,deadline+6000)
})
test('11 暂停时回座顺序不应影响原操作期限',()=>{
  for(const offset of [0,1,7]){
    const r=live(),a=r.classic.wait.i,end=r.deadline
    for(const i of r.people.keys())presence(r,i,false,1700)
    presence(r,(a+offset)%8,true,9500)
    presence(r,a,true,9900)
    assert.equal(r.deadline,end+7800)
  }
})
test('12 主公选将暂停与其他人选将暂停各保留剩余秒数',()=>{
  const r=lobby();r.allowHeroPick=true
  send(r,0,'start')
  for(const t of [2000,5000]){
    const due=r.deadline
    for(const i of r.people.keys())presence(r,i,false,t)
    assert.equal(r.paused.remaining,due-t)
    const i=r.selection.lord
    presence(r,i,true,t+1500)
    assert.equal(r.deadline,due+1500)
    if(t===2000)send(r,i,'choose',{hero:r.people[i].offers[0]},4000)
  }
})
test('13 单人掉线只在托管截止后推进一次',()=>{
  const r=live(),key=r.key
  presence(r,r.classic.wait.i,false,2000)
  assert.equal(expire(r,11999),false)
  assert.equal(expire(r,12000),true)
  assert.equal(expire(r,12000),false)
  assert.equal(r.key,key+1)
})
test('14 旧版三人等待房关闭自选后清除历史候选',()=>{
  const r=lobby(3)
  r.people[2].pick=0;r.people[2].offers=[0,1]
  dealOffers(r)
  assert.ok(!('pick' in r.people[2])&&!r.people[2].offers)
})

async function withServer(fn){
  const http=createServer(),app=service(http,':memory:'),clients=[]
  http.listen(0,'127.0.0.1');await once(http,'listening')
  const port=http.address().port
  const connect=(cookie=makeToken())=>{
    const socket=io('http://127.0.0.1:'+port,{forceNew:true,transports:['websocket'],reconnection:false,extraHeaders:{cookie:'sgs_guest_'+port+'='+cookie}})
    const c={socket,cookie,send:data=>socket.timeout(4000).emitWithAck('request',data)}
    socket.on('sync',s=>c.s=s)
    clients.push(c)
    return c
  }
  try{await fn(connect,app)}finally{clients.forEach(c=>c.socket.close());await app.close()}
}
const create={op:'create',name:'甲',size:8,allowHeroPick:false}
const play=(c,type,id,data={})=>c.send({op:'play',action:{type,id,key:c.s.key,...data}})
test('15 口令房同设备首次双标签同时加入只保留一个席位',()=>withServer(async connect=>{
  const h=connect(),g=connect(),t=connect(g.cookie),password='test-only'
  const {code}=await h.send({...create,password})
  const replies=await Promise.all([g,t].map(c=>c.send({op:'join',code,name:'乙',password})))
  assert.equal(replies.filter(x=>x.ok).length,1)
  assert.match(replies.find(x=>!x.ok).error,/已入席|已经入席/)
}))
test('16 移出后新入席玩家复用请求编号也能正常准备',()=>withServer(async connect=>{
  const h=connect(),g=connect(),b=connect()
  const {code}=await h.send(create),join={op:'join',code,name:'乙'}
  await g.send(join);await play(g,'ready','first')
  assert.ok((await h.send({op:'kick',seat:1,key:h.s.key})).ok)
  await b.send(join)
  assert.ok((await play(b,'ready','first')).ok)
  assert.ok(b.s.people[1].ready)
}))
test('17 不允许空白或仅含不可见字符的昵称',()=>withServer(async connect=>{
  for(const name of ['   ','\u200b','\u202E','\u200d','\u0301']){
    const c=connect()
    assert.equal((await c.send({...create,name})).ok,false)
  }
}))
test('18 超长昵称不落库，合法中文和表情可入席',()=>withServer(async (connect,app)=>{
  const c=connect()
  assert.equal((await c.send({...create,name:'将'.repeat(11)})).ok,false)
  assert.equal(app.summary('',0).counts.users,0)
  assert.ok((await c.send({...create,name:'赵云🐉'})).ok)
}))
test('19 观战退出后可直接重新加入等待房',()=>withServer(async connect=>{
  const h=connect(),c=connect(),{code}=await h.send(create)
  assert.ok((await c.send({op:'watch',code})).ok)
  assert.equal((await c.send({op:'join',name:'乙',code})).ok,false)
  await c.send({op:'leave'})
  assert.ok((await c.send({op:'join',name:'乙',code})).ok)
}))
test('20 开局后旁观者不能执行准备与出牌，退出不改变牌局',()=>withServer(async connect=>{
  const h=connect(),w=connect(),{code}=await h.send(create)
  await w.send({op:'watch',code});await play(h,'start','start')
  const key=h.s.key
  assert.equal((await w.send({op:'play',action:{type:'ready',id:'x',key}})).ok,false)
  await w.send({op:'leave'})
  assert.equal(h.s.key,key)
}))
