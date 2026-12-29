import {test} from 'node:test'
import {createServer} from 'node:http'
import {once} from 'node:events'
import type {AddressInfo} from 'node:net'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {io} from 'socket.io-client'
import {service} from '../server/service.ts'
import type {Snap} from '../shared/room.ts'

async function boot(path=':memory:'){
  const server=createServer()
  const app=service(server,path)
  server.listen(0,'127.0.0.1');await once(server,'listening')
  const url='http://127.0.0.1:'+(server.address() as AddressInfo).port
  const client=()=>{
    const socket=io(url,{forceNew:true,transports:['websocket'],reconnection:false})
    const c={s:null as Snap|null,socket,send:(v:unknown)=>socket.timeout(3000).emitWithAck('request',v)}
    socket.on('sync',v=>{c.s=v})
    return c
  }
  return {client,close:app.close}
}
async function until(cond:()=>unknown){
  for(let i=0;i<140;i++){if(cond())return;await new Promise(res=>setTimeout(res,15))}
  throw Error('waiting for sync timed out')
}
test('好友房关闭自选后不下发候选，房主和访客都不能指定武将，服务重启沿用设置',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'pick-mode-')),path=join(dir,'rooms.db')
  let app=await boot(path)
  const cs=[app.client(),app.client()]
  let seq=0
  const act=(i:number,type:string,data={})=>cs[i].send({op:'play',action:{id:String(++seq),type,key:cs[i].s!.key,...data}})
  const randomOnly=()=>cs.every(c=>c.s?.allowHeroPick===false&&!('draft' in c.s)&&!('pick' in c.s))
  try{
    const a=await cs[0].send({op:'create',size:6,name:'甲',allowHeroPick:false})
    assert.ok(a.ok)
    const b=await cs[1].send({op:'join',code:a.code,name:'乙',allowHeroPick:true})
    assert.ok(b.ok)
    await until(()=>cs[0].s?.people.length===2)
    assert.ok(randomOnly())
    assert.equal((await act(1,'heroPick',{allowHeroPick:true})).ok,false)
    assert.equal((await act(0,'heroPick',{allowHeroPick:'false'})).ok,false)
    assert.ok((await act(0,'heroPick',{allowHeroPick:true})).ok)
    await until(()=>cs.every(c=>c.s?.allowHeroPick===true))
    assert.ok(cs.every(c=>!c.s!.draft))
    const hero=0
    assert.equal((await act(1,'choose',{hero})).ok,false)
    assert.ok((await act(1,'ready')).ok)
    await until(()=>cs[0].s?.people[1].ready)
    const key=cs[0].s!.key
    assert.ok((await act(0,'heroPick',{allowHeroPick:false})).ok)
    await until(randomOnly)
    assert.ok(cs.every(c=>!c.s!.people[1].ready))
    assert.equal((await act(1,'ready',{key})).ok,false)
    assert.equal((await act(0,'start')).ok,false)
    for(const i of [0,1])assert.equal((await act(i,'choose',{hero})).ok,false)
    cs.forEach(c=>c.socket.close())
    await app.close();app=await boot(path)
    for(const [i,t] of [a,b].entries()){
      cs[i]=app.client()
      assert.ok((await cs[i].send({op:'resume',code:a.code,token:t.token})).ok)
    }
    assert.ok(randomOnly())
    assert.ok((await act(1,'ready')).ok)
    assert.ok((await act(0,'start')).ok)
    await until(()=>cs.every(c=>c.s?.phase==='classic'))
    assert.equal(new Set(cs[0].s!.classic!.ps.map(p=>p.hero)).size,6)
    assert.equal((await act(0,'heroPick',{allowHeroPick:true})).ok,false)
  }finally{
    cs.forEach(c=>c.socket.close())
    await app.close();rmSync(dir,{recursive:true,force:true})
  }
})
test('身份局独立客户端，带未完成操作的房间重启、逐席回座与再操作',async()=>{
  const {autoClassic}=await import('../shared/classic.ts')
  const dir=mkdtempSync(join(tmpdir(),'classic-')),path=join(dir,'rooms.db')
  let app=await boot(path)
  const clients=Array.from({length:5},app.client)
  try{
    const result=await clients[0].send({op:'create',size:5,name:'甲',variant:'classic'})
    const {code}=result,auth=[result.token]
    for(let i=1;i<5;i++)auth.push((await clients[i].send({op:'join',name:'席'+i,code})).token)
    await until(()=>clients.every(c=>c.s?.people.length===5))
    let seq=0
    const act=async(i:number,type:string,extra={})=>{
      const key=clients[i].s!.key
      const result=await clients[i].send({op:'play',action:{type,id:'A'+(++seq),key,...extra}})
      assert.ok(result.ok,result.error)
      if(type!=='ready')await until(()=>clients.every(c=>c.s!.key===key+1))
    }
    for(let i=1;i<5;i++)await act(i,'ready')
    await act(0,'start')
    const lord=clients[0].s!.selection!.lord
    const others=clients.map((_,i)=>i).filter(i=>i!==lord)
    const original=clients.map(c=>c.s!.selection!.role)
    const first=clients[lord].s!.draft!
    assert.equal(first.length,5)
    assert.ok(others.every(i=>!clients[i].s!.draft))
    assert.equal((await clients[others[0]].send({op:'play',action:{id:'early',type:'choose',hero:first[0],key:clients[0].s!.key}})).ok,false)
    await act(lord,'choose',{hero:first[0]})
    assert.ok(others.every(i=>clients[i].s!.draft?.length===3))
    const offers=clients.map(c=>c.s!.draft)
    const deadline=clients[0].s!.deadline,disconnectedAt=Date.now()
    let resumedDeadline=0
    for(const c of clients)c.socket.close()
    await app.close();app=await boot(path)
    for(let i=0;i<5;i++){
      clients[i]=app.client()
      assert.ok((await clients[i].send({op:'resume',token:auth[i],code})).ok)
      assert.deepEqual(clients[i].s!.draft,offers[i])
      const current=clients[i].s!.deadline
      if(!i){
        // Only time with zero humans is excluded. A second reconnect must not reset it.
        assert.ok(current>=deadline&&current-deadline<=Date.now()-disconnectedAt+15)
        resumedDeadline=current
      }
      assert.equal(current,resumedDeadline)
      assert.equal(clients[i].s!.selection!.role,original[i])
    }
    const requests=others.map(i=>clients[i].send({op:'play',action:{id:'pick'+i,key:clients[i].s!.key,type:'choose',hero:offers[i]![1]}}))
    for(const reply of await Promise.all(requests))assert.ok(reply.ok,reply.error)
    await until(()=>clients.every(c=>c.s?.phase==='classic'))
    for(const [i,c] of clients.entries()){
      assert.equal(c.s!.classic!.ps[i].role,original[i])
      assert.equal(c.s!.classic!.ps[i].hero,i===lord?first[0]:offers[i]![1])
    }
    for(let k=0;k<8;k++){
      const i=clients[0].s!.classic!.actor
      if(clients[i].s!.classic!.stage!=='play'||k===7)break
      await act(i,'classic',{action:autoClassic(clients[i].s!.classic!)})
    }
    const before=clients.map(c=>c.s!.classic!)
    assert.equal(before.filter(v=>v.opts.length).length,1)
    for(const c of clients)c.socket.close()
    await app.close();app=await boot(path)
    for(let i=0;i<5;i++){
      clients[i]=app.client()
      assert.ok((await clients[i].send({op:'resume',token:auth[i],code})).ok)
      assert.deepEqual(clients[i].s!.classic,before[i])
      assert.ok(before[i].ps.every(u=>!('hand'in u)))
    }
    const actor=before[0].actor
    await act(actor,'classic',{action:autoClassic(before[actor])})
    assert.ok(clients.every(c=>c.s!.classic?.actor===clients[0].s!.classic?.actor))
  }finally{
    for(const c of clients)c.socket.close()
    await app.close();rmSync(dir,{recursive:true,force:true})
  }
})

test('十二个连接同步五谷牌池，跨席拒绝、刷新、依次取完与两种存档',async()=>{
  const {openStore}=await import('../server/storage.ts')
  const {room,guest,command}=await import('../shared/room.ts')
  const {writeFileSync}=await import('node:fs')
  for(const format of ['sqlite','json']){
    const dir=mkdtempSync(join(tmpdir(),'harvest-')),path=join(dir,'rooms.db')
    if(format==='json')writeFileSync(path,'[]')
    const r=room('',12,'甲','classic',11)
    r.showcase=true
    const keys=Array.from({length:12},(_,i)=>'test'+i)
    for(let i=1;i<12;i++)r.people.push({...guest('席'+i),ready:true})
    command(r,0,{type:'start',key:r.key,id:'start'})
    if(r.classic!.wait?.job.k==='wangzun')command(r,r.classic!.wait.i,{type:'classic',key:r.key,id:'pass',action:{id:'pass'}})
    const id=r.classic!.wait!.opts.find(o=>o.label==='五谷丰登')!.id
    command(r,0,{type:'classic',key:r.key,id:'open',action:{id}})
    r.code='123456';r.deadline=Date.now()+15000
    const store=openStore(path)
    store.save({r,keys,updated:Date.now()});store.close()
    const app=await boot(path),cs=keys.map(app.client)
    try{
      const resume=async(i:number)=>assert.ok((await cs[i].send({op:'resume',code:r.code,token:keys[i]})).ok)
      await Promise.all(keys.map((_,i)=>resume(i)))
      const choose=(i:number,k:number)=>cs[i].send({op:'play',action:{type:'classic',id:'play'+k,key:cs[i].s!.key,action:{id:'pick',ids:[r.classic!.pool[k]]}}})
      assert.equal((await choose(1,0)).ok,false)
      for(let i=0;i<12;i++){
        if(i===3){cs[i].socket.close();cs[i]=app.client();await resume(i)}
        for(const [j,client] of cs.entries()){
          const v=client.s!.classic!
          assert.deepEqual(v.harvest!.cards,r.classic!.pool)
          assert.deepEqual(v.pool,r.classic!.pool.slice(i))
          assert.equal(v.opts.length,j===i?1:0)
          assert.equal(Object.keys(v.harvest!.taken).length,i)
        }
        assert.ok((await choose(i,i)).ok)
        await until(()=>cs.every(c=>c.s!.key===r.key+i+1))
      }
      assert.ok(cs.every((c,i)=>c.s!.classic!.harvest===null&&c.s!.classic!.hand.includes(r.classic!.pool[i])))
    }finally{
      for(const c of cs)c.socket.close()
      await app.close();rmSync(dir,{recursive:true,force:true})
    }
  }
})

test('双方联机：仅操作方能看选项，重启仍按原牌背取牌，本轮跳过跨锦囊保留',async()=>{
  const {room,guest,command}=await import('../shared/room.ts')
  const {pack,classicMove}=await import('../shared/classic.ts')
  const {openStore}=await import('../server/storage.ts')
  const dir=mkdtempSync(join(tmpdir(),'tricks-')),path=join(dir,'rooms.db')
  const r=room('',2,'甲','classic',11)
  r.people.push({...guest('乙'),ready:true})
  command(r,0,{type:'start',key:r.key,id:'first'})
  const d=r.classic!
  const cid=(n:string)=>pack.findIndex(p=>p.name===n)
  d.ps[0].hand=['顺手牵羊','过河拆桥','无懈可击','铁索连环','火攻','杀'].map(cid)
  d.ps[1].hero=9
  d.ps[1].hand=['闪','桃','酒'].map(cid)
  d.ps[1].gear=[cid('青釭剑')]
  d.deck=pack.map((_,i)=>i).filter(i=>!d.ps.some(u=>u.hand.includes(i)||u.gear.includes(i)))
  d.tasks.unshift(d.wait!.job)
  classicMove(d,0,{id:'end'})
  r.code='654321'
  const keys=['actor','opponent']
  const store=openStore(path)
  store.save({r,keys,updated:Date.now()});store.close()
  let app=await boot(path),cs=keys.map(app.client)
  async function resume(){
    for(const [i,c] of cs.entries())assert((await c.send({op:'resume',token:keys[i],code:r.code})).ok)
    await until(()=>cs.every(c=>!!c.s?.classic))
  }
  const send=(i:number,id:string,targets:number[]=[],ids:number[]=[],stamp='s'+cs[i].s!.key)=>
    cs[i].send({op:'play',action:{type:'classic',id:stamp,key:cs[i].s!.key,action:{id,targets,ids}}})
  async function play(id:string,targets:number[]=[],ids:number[]=[]){
    const prev=cs[0].s!.key
    assert.ok((await send(0,id,targets,ids)).ok)
    await until(()=>cs.every(c=>c.s!.key===prev+1))
  }
  try{
    await resume()
    await play('card'+cid('顺手牵羊'),[1])
    await play('skipRound')
    const view=cs[0].s!.classic!
    assert(view.counterSkipped)
    assert(!cs[1].s!.classic!.counterSkipped)
    assert.equal(view.opts.filter(o=>o.zone==='hand').length,3)
    assert(!JSON.stringify(cs[0].s).includes('"slots"'))
    assert(!cs[1].s!.classic!.opts.length)
    assert.equal((await send(1,'back1')).ok,false)
    assert.equal((await send(0,'id'+cid('酒'))).ok,false)
    for(const c of cs)c.socket.close()
    await app.close()
    const disk=openStore(path)
    const expected=disk.rooms[0].r.classic!.wait!.job.slots![1]
    disk.close()
    app=await boot(path);cs=keys.map(app.client)
    await resume()
    assert.deepEqual(cs[0].s!.classic!,view)
    const stamp='s'+cs[0].s!.key
    await play('back1')
    assert(cs[0].s!.classic!.hand.includes(expected))
    assert(!cs[1].s!.classic!.hand.includes(expected))
    assert((await send(0,'back1',[],[],stamp)).ok)
    assert.equal(cs[1].s!.classic!.hand.length,2)
    await play('card'+cid('过河拆桥'),[1])
    assert.equal(cs[0].s!.classic!.stage,'take')
    await play('id'+cid('青釭剑'))
    assert.equal(cs[1].s!.classic!.ps[1].gear.length,0)
    await play('card'+cid('铁索连环'),[0,1])
    await play('card'+cid('火攻'),[0])
    await play('show',[],[cid('杀')])
    await play('burn',[],[cid('杀')])
    for(const c of cs)assert(c.s!.classic!.ps.every(u=>!u.linked&&u.hp===u.max-1))
    assert(cs[0].s!.classic!.hand.includes(cid('无懈可击')))
  }finally{
    for(const c of cs)c.socket.close()
    await app.close()
    rmSync(dir,{recursive:true,force:true})
  }
})
