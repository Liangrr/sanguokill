import {test} from 'node:test'
import assert from 'node:assert/strict'
import {room,guest,command,presence,publicBoard,snapshot} from '../shared/room.ts'
import {newClassic,autoClassic,classicMove,classicView,replayClassic,pack,kind} from '../shared/classic.ts'
import {openStore} from '../server/storage.ts'
import {presets} from '../shared/pool.ts'
const json=x=>JSON.parse(JSON.stringify(x))
function game(n,seed,roster=presets.全开,rules=3,nation=false){
 return newClassic(n,undefined,nation,seed,false,undefined,2,nation?undefined:roster,rules)
}
function advance(d,level='expert'){
 const i=d.wait.i
 assert.ok(d.actions.length<6000)
 classicMove(d,i,autoClassic(classicView(d,i,d.log.length),false,level))
}
function inventory(d){
 const cards=d.bin.concat(d.deck,d.pool,d.ps.flatMap(p=>p.hand.concat(p.gear,p.delay)))
 assert.equal(new Set(cards).size,cards.length)
 assert.ok(cards.every(id=>id>=0&&pack[id]))
 if(d.winner)assert.equal(cards.length,pack.length)
}
test('91 纯 SP 六人对局中，每次决策仅轮到的玩家有选项',()=>{
 const d=game(6,4101,presets['纯 SP'])
 while(!d.winner){
  for(const i of d.ps.keys()){
   const v=classicView(d,i,d.log.length)
   assert.equal(v.opts.length>0,d.wait.i===i)
   if(d.wait.i!==i)assert.ok(!v.prompt&&!v.stage&&!v.inspected)
  }
  advance(d)
 }
})
test('92 全神十二人多次中途序列化，结算与完整回放一致',()=>{
 let d=game(12,56312,presets.全神场)
 while(!d.winner){
  if(d.actions.length%13===0)d=json(d)
  advance(d)
 }
 assert.deepEqual(json(replayClassic(d)),json(d));inventory(d)
})
test('93 三代规则存档各自保留原版本和判定顺序',()=>{
 for(const version of [1,2,3]){
  const d=game(8,15002,presets.混合场,version)
  while(!d.winner)advance(d)
  assert.equal(d.rules,version)
  assert.deepEqual(json(replayClassic(json(d))),json(d))
 }
})
test('94 国战各人数的阵亡座位清空手牌与装备，存活双将不重复',()=>{
 for(let n=4;n<=8;n++){
  const d=game(n,880+n,undefined,3,true)
  while(!d.winner)advance(d,'hard')
  assert.equal(new Set(d.ps.flatMap(p=>[p.hero,p.second])).size,n*2)
  for(const p of d.ps.filter(p=>p.dead))assert.ok(!p.hand.length&&!p.gear.length&&!p.delay.length)
  inventory(d)
 }
})
test('95 全开池同名同场，检查每步装备槽唯一和实体牌不重复',()=>{
 for(const seed of [345,761,1901]){
  const d=game(12,seed,{...presets.全开,same:true})
  while(!d.winner){
   for(const p of d.ps)assert.equal(new Set(p.gear.map(kind)).size,p.gear.length)
   inventory(d);advance(d)
  }
  inventory(d)
 }
})
test('96 单挑到十二人每局截取首段回放，接续原行动直到结束',()=>{
 for(let n=2;n<=12;n++){
  const d=game(n,7120+n)
  while(!d.winner)advance(d,'normal')
  const mid=Math.floor(d.actions.length/2)
  const restored=json(replayClassic(d,mid))
  for(const m of d.actions.slice(mid))classicMove(restored,restored.wait.i,m)
  assert.deepEqual(json(restored),json(d))
 }
})
function eight(){
 const r=room('160577',8,'甲')
 while(r.people.length<8)r.people.push({...guest('乙'),ready:true})
 r.allowHeroPick=false;r.roster=presets.标准场
 command(r,0,{type:'start',key:r.key,id:'start'},1000)
 return r
}
function step(r,now=1100){
 const i=r.classic.wait.i,key=r.key
 const a={id:'step'+key,type:'classic',key,action:autoClassic(snapshot(r,i).classic,false,'hard')}
 command(r,i,a,now)
 return {i,a}
}
test('97 标准八人全程重复提交，任何操作只推进一次',()=>{
 const r=eight()
 while(r.phase!=='end'){
  const {i,a}=step(r)
  command(r,i,a,1101)
  assert.equal(r.key,a.key+1)
  assert.ok(r.key<6000)
 }
 inventory(r.classic)
})
test('98 标准八人断线重入后再战保留配置并重置公开战场',()=>{
 const r=eight()
 for(let i=0;i<6&&r.phase==='classic';i++)step(r)
 for(const i of r.people.keys())presence(r,i,false,4000)
 assert.equal(publicBoard(r).paused,true)
 for(const i of r.people.keys())presence(r,i,true,14000)
 while(r.phase==='classic')step(r,14100)
 command(r,r.host,{id:'again',key:r.key,type:'again'},14200)
 assert.ok(!r.classic&&!r.pausedMs&&!r.allowHeroPick)
 assert.deepEqual(r.roster,presets.标准场)
 assert.ok(publicBoard(r).seats.every(p=>p.hero==null&&!p.role))
})
function savedGame(callback){
 const store=openStore(':memory:')
 try{
  const r=eight(),names=r.people.map((_,i)=>'seat'+i)
  const rec={r,keys:[...names],updated:r.classic.started}
  const db=store
  for(const [seat,digest] of names.entries()){
   // Register all profiles before the first in-game snapshot.
   const temp={r:room('20000'+seat,2,digest),keys:[digest],updated:rec.updated}
   db.save(temp,{digest,seat:0,name:digest,avatar:0})
   db.remove(temp.r.code)
  }
  rec.players=names.map(k=>db.player(k).id)
  db.save(rec)
  while(r.phase==='classic')step(r)
  rec.updated+=10000
  db.save(rec);db.save(rec)
  callback(store,rec,names)
 }finally{store.close()}
}
test('99 同一终局多次落库只统计一次胜负和技能出场',()=>savedGame((store,rec,names)=>{
 const summary=store.summary('',0)
 assert.equal(summary.counts.completed,1)
 assert.equal(summary.strength.reduce((n,v)=>n+v.tracked,0),8)
 assert.equal(summary.duration.seconds,10)
 for(const k of names){
  const p=store.profile(k)
  assert.equal(p.games,1);assert.equal(p.history.length,1)
 }
}))
test('100 八人归档战报对所有完赛者一致且不保留私密决策',()=>savedGame((store,rec,names)=>{
 const report=store.report(names[0],rec.gameId)
 assert.deepEqual(report.lines,rec.r.classic.log)
 for(const k of names)assert.deepEqual(store.report(k,rec.gameId),report)
 assert.equal(store.report('visitor',rec.gameId),null)
 assert.ok(!report.actions&&!report.seed&&report.rows.every(p=>!p.hand&&!p.opts))
 assert.equal(report.frames.at(-1)[0],report.lines.length)
}))
