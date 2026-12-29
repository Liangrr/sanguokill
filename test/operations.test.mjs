import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {io} from 'socket.io-client'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {service} from '../server/service.ts'
import {room,guest,presence,expire,command} from '../shared/room.ts'
import {presets} from '../shared/pool.ts'

async function boot(path=':memory:'){
  const server=createServer(),app=service(server,path)
  server.listen(0,'127.0.0.1');await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port
  const client=()=>{
    const socket=io(url,{forceNew:true,transports:['websocket'],reconnection:false})
    const c={socket,send:v=>socket.timeout(3000).emitWithAck('request',v)}
    socket.on('sync',v=>c.s=v);socket.on('observe',v=>c.board=v)
    return c
  }
  return {client,app}
}
test('口令房观战只读，隐藏身份、选将、手牌、消息与凭据，支持转交房主',async()=>{
  const {client,app}=await boot()
  const h=client(),g=client(),w=client(),x=client()
  try{
    const password='test-only-8'
    const {code}=await h.send({op:'create',size:5,name:'甲',password,allowHeroPick:false,difficulty:'expert'})
    assert.ok(code);assert.equal(h.s.difficulty,'expert')
    assert.equal((await x.send({op:'join',code,name:'丙',password:'wrong'})).ok,false)
    assert.equal((await w.send({op:'watch',code})).ok,false)
    const y=client()
    assert.equal((await y.send({op:'watch',code,password})).ok,true)
    assert.equal(y.s,undefined);assert.equal(y.board.seats.length,1)
    assert.equal((await y.send({op:'play',action:{type:'start',key:h.s.key,id:'wrong'}})).ok,false)
    assert.equal((await y.socket.timeout(2500).emitWithAck('chat:send',{})).ok,false)
    const play=(c,type,extra={})=>c.send({op:'play',action:{type,id:type,key:c.s.key,...extra}})
    await g.send({op:'join',code,name:'乙',password})
    assert.ok(!(await play(g,'transfer',{seat:0})).ok)
    const moved=once(g.socket,'sync')
    assert.ok((await play(h,'transfer',{seat:1})).ok)
    await moved;assert.equal(g.s.host,1)
    assert.ok(!(await play(h,'start')).ok)
    const ready=once(g.socket,'sync')
    await play(h,'ready');await ready
    const event=once(y.socket,'observe')
    assert.ok((await play(g,'start')).ok)
    const [board]=await event
    assert.equal(board.seats.filter(s=>s.role).length,1)
    assert.doesNotMatch(JSON.stringify(board),/test-only|hand|token|hash|selection|seed|offers|deck|opts|actions|attitude|logFrom|players|chat/)
    assert.doesNotMatch(JSON.stringify(g.s),/test-only|password|salt/)
    const info=app.summary('',0),r=info.rooms[0]
    assert.equal(info.counts.users,2);assert.equal(r.watchers,1)
    assert.throws(()=>app.closeRoom(code,r.key-1,r.updated))
    const closed=once(y.socket,'closed')
    app.closeRoom(code,r.key,r.updated);await closed
    assert.equal(app.summary('',0).anomalies[0].status,'aborted')
    y.socket.close()
  }finally{for(const c of [h,g,w,x])c.socket.close();await app.close()}
})

test('禁将重启保留，房主改池无法绕过，旧房配置独立',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'sgs-ops-')),file=join(dir,'test.db')
  let {app}=await boot(file)
  try{
    app.ban([0,1],'')
    assert.throws(()=>app.ban([2],''))
    assert.throws(()=>app.ban([9999],'0,1'))
    await app.close()
    const next=await boot(file);app=next.app
    const c=next.client()
    assert.ok((await c.send({op:'create',size:2,name:'甲'})).ok)
    assert.deepEqual(c.s.roster.bans,[0,1])
    app.ban([],'0,1')
    assert.ok((await c.send({op:'play',action:{type:'roster',id:'new',key:c.s.key,roster:presets.全开}})).ok)
    assert.deepEqual(c.s.roster.bans,[0,1]);c.socket.close()
  }finally{await app.close();rmSync(dir,{force:true,recursive:true})}
})

test('断线保留真人席，短暂掉线不延时，超时由人机接管后仍可回座',()=>{
  const r=room('112233',2,'甲')
  r.people.push(guest('乙'));r.people[1].ready=true
  command(r,0,{type:'start',key:r.key,id:'a'},1000)
  const deadline=r.deadline,i=r.classic.wait.i
  presence(r,i,false,1100);assert.equal(r.deadline,11100)
  presence(r,i,true,1200);assert.equal(r.deadline,deadline)
  presence(r,i,false,1300);assert.equal(expire(r,11300),true)
  assert.equal(r.classic.actions.length,1)
  presence(r,i,true,11400)
  assert.ok(r.people[i].online&&!r.people[i].bot)
  assert.equal(r.returnDeadline,undefined)
})

test('全员离线暂停选将和战斗，序列化后精确续计，单席断网不延时',()=>{
  for(const pick of [true,false]){
    const r=room('112233',8,'甲')
    r.allowHeroPick=pick
    while(r.people.length<8)r.people.push(guest('乙'))
    r.people.forEach(p=>p.ready=true)
    command(r,0,{type:'start',key:r.key,id:'go'},1000)
    const deadline=r.deadline,actor=r.classic?.wait.i??r.selection.lord
    for(let i=0;i<8;i++)presence(r,i,false,2000)
    const copy=JSON.parse(JSON.stringify(r))
    assert.equal(copy.deadline,0)
    assert.equal(expire(copy,100000),false)
    assert.equal(copy.key,r.key)
    assert.equal(copy.paused.remaining,deadline-2000)
    presence(copy,actor,true,100000)
    assert.equal(copy.deadline,100000+deadline-2000)
    const j=(actor+1)%8
    presence(copy,j,true,101000)
    presence(copy,actor,false,102000);presence(copy,actor,true,103000)
    assert.equal(copy.deadline,100000+deadline-2000)
  }
})
test('离开与移出释放候选，房主自动继任不锁选，难度改变清准备',async()=>{
  const {app,client}=await boot()
  const seats=[client(),client(),client()]
  const [a,b,c]=seats
  let n=0
  const play=(s,type,data={})=>s.send({op:'play',action:{type,id:'cmd'+n++,key:s.s.key,...data}})
  try{
    const {code}=await a.send({op:'create',size:3,name:'甲',roster:{...presets.全开,free:true}})
    for(const g of [b,c])await g.send({op:'join',code,name:'乙'})
    assert.equal(c.s.draft.length,82)
    const picked=once(a.socket,'sync')
    assert.ok((await play(c,'choose',{hero:c.s.draft[0]})).ok)
    await picked
    assert.ok(a.s.draft.length<82)
    const removed=once(b.socket,'sync')
    assert.ok((await a.send({op:'kick',key:a.s.key,seat:2})).ok)
    await removed
    assert.equal(a.s.draft.length,82)
    const ready=once(a.socket,'sync')
    assert.ok((await play(b,'ready')).ok)
    await ready
    const difficulty=once(b.socket,'sync')
    assert.ok((await play(a,'difficulty',{difficulty:'expert'})).ok)
    await difficulty
    assert.equal(a.s.people[1].ready,false)
    assert.equal((await play(a,'start')).ok,false)
    const readyAgain=once(a.socket,'sync')
    await play(b,'ready');await readyAgain
    const reserved=once(b.socket,'sync')
    await play(a,'choose',{hero:a.s.draft[0]})
    await reserved
    const update=once(b.socket,'sync')
    await a.send({op:'leave'});await update
    assert.equal(b.s.draft.length,82)
    assert.equal(b.s.host,b.s.me);assert.equal(b.s.people[b.s.me].ready,false)
    assert.ok((await play(b,'choose',{hero:b.s.draft[0]})).ok)
  }finally{for(const s of seats)s.socket.close();await app.close()}
})

import {openStore} from '../server/storage.ts'

test('服务意外停止后，在首人回座前已扣除停机时间，反复启动不会刷新房间期限',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'restart-clock-')),path=join(dir,'rooms.db')
  const updated=Date.now()-3700000
  try{
    const store=openStore(path)
    try{
      const r=room('642813',2,'甲')
      r.people.push(guest('乙'));r.people[1].ready=true
      command(r,0,{type:'start',id:'go',key:r.key},updated)
      r.classic.started=updated-10000
      store.save({r,keys:['a','b'],updated})
    }finally{store.close()}
    for(let i=0;i<2;i++){
      const {app}=await boot(path)
      try{
        const data=app.summary('',0)
        assert.equal(data.rooms[0].paused,true)
        assert.equal(data.rooms[0].updated,updated)
        assert.equal(data.anomalies.length,0)
      }finally{await app.close()}
    }
  }finally{rmSync(dir,{recursive:true,force:true})}
})

test('同毫秒断线回座后，正在进行的长局仍能被识别',()=>{
  const store=openStore(':memory:')
  try{
    const r=room('123456',2,'甲')
    r.people.push(guest('乙'));r.people[1].ready=true
    command(r,0,{type:'start',id:'go',key:r.key},1000)
    r.classic.started=1000
    const rec={r,keys:['a','b'],updated:2000}
    presence(r,0,false,2000);presence(r,1,false,2000)
    store.save(rec)
    presence(r,r.classic.wait.i,true,2000)
    store.save(rec)
    assert.equal(store.summary('',0).anomalies.length,1)
  }finally{store.close()}
})
test('断线挂起一个小时不计长局或平均局时，重新开局清计时',()=>{
  const store=openStore(':memory:')
  try{
    const r=room('234567',2,'甲')
    r.people.push(guest('乙'));r.people[1].ready=true
    command(r,0,{type:'start',id:'start',key:r.key},1000)
    r.classic.started=1000
    const rec={r,keys:['a','b'],updated:1000}
    store.save(rec)
    presence(r,0,false,2000);presence(r,1,false,2000)
    rec.updated=2000;store.save(rec)
    assert.equal(store.summary('',0).anomalies.length,0)
    const resumed=3602000
    presence(r,r.classic.wait.i,true,resumed)
    assert.equal(r.pausedMs,3600000)
    r.classic.winner='先手';r.phase='end';r.deadline=0
    rec.updated=resumed+9000;store.save(rec)
    assert.equal(store.summary('',0).duration.seconds,10)
    assert.equal(store.summary('',0).anomalies.length,0)
    command(r,0,{type:'again',id:'again',key:r.key},rec.updated+1)
    assert.equal(r.pausedMs,undefined)
  }finally{store.close()}
})
