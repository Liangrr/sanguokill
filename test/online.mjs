// Run only against an isolated test instance. Each player has a separate cookie jar.
import {io} from 'socket.io-client'
import assert from 'node:assert/strict'
import {autoClassic} from '../shared/classic.ts'
import {setTimeout as wait} from 'node:timers/promises'
const local=process.env.QA_GAME_URL
if(!local)throw Error('请指定独立测试服务 QA_GAME_URL')
const address=(await (await fetch(local+'/invite-base')).json()).address||local
const apiHeaders={'x-sgs-client':'1'}
const adminHeaders={'x-sgs-admin':'1'}
const admin=async()=>await (await fetch(local+'/manage/status',{headers:adminHeaders})).json()
if(local!==address){
 for(const path of ['/manage','/manage/status','/manage/backup']){
   const r=await fetch(address+path,{headers:adminHeaders,method:path.endsWith('backup')?'POST':'GET'})
   assert.equal(r.status,404)
 }
}
const initial=await admin()
const players=[]
async function connect(cookie,idx){
 const url=idx%2?address:local
 if(!cookie){
  const r=await fetch(url+'/api/me',{method:'POST',headers:apiHeaders})
  assert.ok(r.ok)
  assert.match(r.headers.get('set-cookie'),/HttpOnly/)
  cookie=r.headers.get('set-cookie').split(';')[0]
 }
 const socket=io(url,{auth:{logDelta:idx%2===0},forceNew:true,transports:idx%3?['websocket']:['polling','websocket'],reconnection:false,extraHeaders:{cookie,origin:url}})
 const client={cookie,socket,s:null,send:async payload=>{
   const r=await socket.timeout(4500).emitWithAck('request',payload)
   if(r.error==='操作过快'){await wait(1050);return client.send(payload)}
   return r
 },profile:async()=> (await (await fetch(url+'/api/me',{headers:{...apiHeaders,cookie}})).json()).player}
 socket.on('sync',s=>{
   if(s.logFrom!=null){
     assert.equal(client.s.classic.log.length,s.logFrom)
     s.classic.log=client.s.classic.log.concat(s.classic.log)
   }
   client.s=s
 })
 players.push(client)
 return client
}
async function until(check){
 for(let i=0;i<300;i++){if(check())return;await wait(6)}
 throw Error('同步超时')
}
let serial=0
async function match(n){
 const seats=await Promise.all(Array.from({length:n},(_,i)=>connect('',i)))
 const created=await seats[0].send({op:'create',size:n,name:'同名'})
 assert.equal(created.ok,true,created.error)
 const code=created.code
 for(const c of seats.slice(1))assert.ok((await c.send({op:'join',code,name:'同名'})).ok)
 await until(()=>seats.every(c=>c.s?.people.length===n))
 const profiles=await Promise.all(seats.map(c=>c.profile()))
 assert.equal(new Set(profiles.map(p=>p.id)).size,n)
 const stranger=await connect('',0)
 assert.equal((await stranger.send({op:'recover',code})).ok,false)
 assert.equal(await stranger.profile(),null)
 stranger.socket.close()
 async function act(i,type,action){
   const key=seats[i].s.key
   const req={op:'play',action:{type,...(type==='choose'?{hero:action}:{action}),key,id:String(++serial)}}
   const r=await seats[i].send(req)
   assert.ok(r.ok,r.error)
   if(type==='choose')await until(()=>seats.every(c=>c.s.phase==='classic'||c.s.selection?.locked.includes(i)))
   else if(type!=='ready')await until(()=>seats.every(c=>c.s.key===key+1))
   return req
 }
 for(let i=1;i<n;i++)await act(i,'ready')
 await until(()=>seats[0].s.people.slice(1).every(u=>u.ready))
 await act(0,'start')
 if(n>=4){
   const {lord}=seats[0].s.selection
   const roles=seats.map(c=>c.s.selection.role)
   assert.equal(seats[lord].s.draft.length,5)
   assert.ok(seats.every((c,i)=>i===lord||!c.s.draft))
   const hero=seats[lord].s.draft[4]
   await act(lord,'choose',hero)
   for(let i=0;i<n;i++)if(i!==lord){
     const {draft,selection}=seats[i].s
     assert.equal(selection.lordHero,hero)
     assert.equal(new Set(draft).size,3)
     assert.ok(!draft.includes(hero))
     await act(i,'choose',draft[0])
   }
   assert.equal(new Set(seats[0].s.classic.ps.map(p=>p.hero)).size,n)
   assert.deepEqual(seats.map((c,i)=>c.s.classic.ps[i].role),roles)
 }
 const old=seats[1]
 old.socket.close()
 const recovered=await connect(old.cookie,1)
 assert.ok((await recovered.send({op:'recover',code})).ok)
 seats[1]=recovered
 assert.equal((await recovered.profile()).id,profiles[1].id)
 let turns=0,last
 while(seats[0].s.phase!=='end'){
   assert.ok(++turns<6000)
   const i=seats[0].s.classic.actor
   assert.equal(seats.filter(c=>c.s.classic.opts.length).length,1)
   const v=seats[i].s.classic
   assert.ok(!('players' in v)&&!('deck' in v)&&!('seed' in v))
   last=[i,await act(i,'classic',autoClassic(v))]
 }
 assert.ok((await seats[last[0]].send(last[1])).ok)
 const finished=await Promise.all(seats.map(c=>c.profile()))
 const report=finished[0].history[0].report
 const readReport=cookie=>fetch(local+'/api/report/'+report,{headers:{...apiHeaders,cookie}})
 assert.equal((await readReport(stranger.cookie)).status,404)
 const archive=await (await readReport(seats[0].cookie)).json()
 assert.equal(archive.rows.length,n)
 for(const client of seats)assert.deepEqual(archive.lines,client.s.classic.log)
 assert.ok(archive.rows.some(r=>r.damage>0))
 assert.ok(finished.every(p=>p.ranking.some(u=>u.mine)&&p.heroes.length===1))
 assert.ok(!('actions' in archive)&&!('hand' in archive.rows[0]))
 assert.ok(finished.every(p=>p.games===1&&p.history.length===1))
 assert.ok(finished.some(p=>p.wins||p.draws))
 assert.equal(new Set(seats.map(c=>c.s.classic.winner)).size,1)
 await act(0,'again')
 assert.ok(seats.every(c=>c.s.phase==='lobby'))
 for(const c of seats)await c.send({op:'leave'})
 assert.equal((await recovered.profile()).games,1)
 const renamed=await recovered.send({op:'create',size:2,name:'改名'})
 assert.ok(renamed.ok)
 const user=await recovered.profile()
 assert.equal(user.id,profiles[1].id);assert.equal(user.name,'改名');assert.equal(user.games,1)
 await recovered.send({op:'leave'})
 seats.forEach(c=>c.socket.close())
 console.log(n+' 人完赛 · '+turns+' 步，回座、手牌隔离、改名与战绩一致')
}
try{
 for(const n of [2,5,12])await match(n)
 const end=await admin()
 assert.equal(end.counts.completed-initial.counts.completed,3)
 assert.equal(end.counts.users-initial.counts.users,19)
 assert.equal(end.rooms.length,initial.rooms.length)
 console.log('管理页统计、权限和房间释放通过')
}finally{players.forEach(p=>p.socket.close())}
