import assert from 'node:assert/strict'
import {test} from 'node:test'
import {allHeroIds,candidates,capacity,poolIds,presets,readPool,standardPool} from '../shared/pool.ts'
import {heroIds,officers,deputyId} from '../shared/book.ts'
import {portraitStyle} from '../src/portraits.ts'
import {series} from '../shared/expansion.ts'
import {room,guest,command,dealOffers,expire,snapshot} from '../shared/room.ts'
import {autoClassic,card,classicMove,classicView,newClassic,pack,replayClassic} from '../shared/classic.ts'
const hero=name=>officers.findIndex(x=>x.name===name)
const only=(...names)=>({...presets.全开,bans:allHeroIds.filter(h=>!names.includes(officers[h].name))})
let seq=0
const act=(r,i,type,data={})=>command(r,i,{id:String(++seq),key:r.key,type,...data},100)
test('16 系列 · 保留旧编号、53 人物和 82 个出战版本',()=>{
  assert.deepEqual(poolIds(standardPool()),heroIds)
  assert.equal(heroIds.length,27)
  assert.deepEqual(series.map((_,i)=>allHeroIds.filter(h=>officers[h].group===i).length),[27,9,6,12,4,3,3,3,3,3,3,2,1,1,1,1])
  assert.equal(new Set(allHeroIds.map(h=>officers[h].name)).size,82)
  for(const avatar of [false,true]){
    const images=allHeroIds.filter(h=>officers[h].group).map(h=>portraitStyle(h,avatar))
    assert.equal(new Set(images.map(img=>JSON.stringify(img))).size,55)
    assert.ok(images.every(img=>img.backgroundImage&&!img.backgroundPosition.includes('NaN')))
  }
  assert.equal(capacity(presets.全开),53)
  assert.equal(capacity({...presets.全开,same:true}),82)
  assert.equal(capacity(presets['纯 SP']),6)
  assert.equal(capacity(presets.全神场),12)
  assert.ok(!allHeroIds.includes(deputyId))
  for(const key of ['active','bans']){
    for(const ids of [[-1],[1.5],[0,0],['1'],[999],null])assert.throws(()=>readPool({...standardPool(),[key]:ids},2))
  }
  assert.throws(()=>readPool({...standardPool(),bans:[deputyId]},2))
  for(const cap of [13,-1,true,'0',NaN,0.5])assert.throws(()=>readPool({...standardPool(),cap},2))
  assert.throws(()=>readPool(presets['纯 SP'],7),/还差 1 席/)
})
test('仅剩一个神将名额时，保留神将独占的人物，防止最后一席无候选',()=>{
  const r={...only('赵云','神赵云','神关羽','张飞'),cap:1}
  assert.equal(capacity(r),3)
  assert.ok(!candidates(r,3).includes(hero('神赵云')))
  assert.ok(candidates(r,2).includes(hero('神赵云')))
  assert.ok(!candidates(r,2,[hero('赵云')]).includes(hero('神赵云')))
  assert.ok(candidates({...r,same:true},2,[hero('赵云')]).includes(hero('神赵云')))
  assert.throws(()=>newClassic(3,hero('神赵云'),false,1,false,undefined,2,r),/不足/)
  assert.throws(()=>newClassic(3,hero('曹操'),false,1,false,undefined,2,r),/武将池/)
  assert.throws(()=>newClassic(4,undefined,true,1,false,undefined,2,presets.全开),/不可指定/)
  for(let seed=0;seed<30;seed++){
    const d=newClassic(3,undefined,false,seed,false,undefined,2,r)
    assert.deepEqual(new Set(d.ps.map(p=>p.hero)),new Set(['赵云','神关羽','张飞'].map(hero)))
  }
})
test('改池只允许房主操作，重置准备和选择，刷新时只投影本人的候选',()=>{
  const r=room('100001',2,'甲')
  r.people.push(guest('乙'));dealOffers(r)
  act(r,1,'choose',{hero:snapshot(r,1).draft[0]})
  act(r,1,'ready')
  const before=structuredClone(r)
  assert.throws(()=>act(r,1,'roster',{roster:presets.全开}))
  assert.throws(()=>act(r,0,'roster',{roster:only('曹操')}))
  assert.throws(()=>act(r,0,'roster',{roster:presets.全开,allowHeroPick:'false'}))
  assert.deepEqual(r,before)
  act(r,0,'roster',{allowHeroPick:false,roster:{...only('SP赵云','神赵云'),same:true}})
  assert.ok(!r.people[1].ready)
  assert.equal(r.people[1].pick,undefined)
  assert.equal(snapshot(r,1).draft,undefined)
  assert.throws(()=>act(r,1,'choose',{hero:hero('SP赵云')}))
  assert.throws(()=>act(r,0,'resize',{size:3}),/还差 1 席/)
  act(r,0,'heroPick',{allowHeroPick:true})
  assert.equal(snapshot(r,1).draft.length,2)
  act(r,0,'choose',{hero:hero('神赵云')})
  const v=snapshot(JSON.parse(JSON.stringify(r)),1)
  assert.deepEqual(v.draft,[hero('SP赵云')])
  assert.equal(v.people[0].pick,undefined)
  assert.throws(()=>act(r,1,'choose',{hero:hero('神赵云')}))
  act(r,1,'ready');act(r,0,'start')
  assert.deepEqual(r.classic.ps.map(p=>p.hero),[hero('神赵云'),hero('SP赵云')])
  assert.throws(()=>act(r,0,'roster',{roster:standardPool()}))
})
test('2 人扩为 3 人时若旧选择占用稀缺神将名额，则重新发候选',()=>{
  const r=room('100002',2,'甲')
  act(r,0,'roster',{roster:{...only('赵云','神赵云','神关羽','张飞'),cap:1}})
  r.people[0].offers=[hero('神赵云')]
  act(r,0,'choose',{hero:hero('神赵云')})
  act(r,0,'resize',{size:3})
  assert.equal(snapshot(r,0).pick,undefined)
  assert.ok(!snapshot(r,0).draft.includes(hero('神赵云')))
  act(r,0,'start')
  assert.equal(r.classic.ps.length,3)
})
test('2～12 人自选、超时补选和随机局遵守神将上限与禁将，回放和再来一局沿用设置',()=>{
  for(let n=2;n<=12;n++)for(const manual of [false,true]){
    const r=room('100003',n,'甲')
    const pool=n===12&&manual?presets.全神场:{...presets.混合场,bans:[hero('赵云'),hero('SP赵云'),hero('神吕布')]}
    act(r,0,'roster',{roster:pool,allowHeroPick:manual})
    act(r,0,'start')
    if(manual&&n>=4){
      assert.equal(r.phase,'draft')
      assert.equal(r.people[r.selection.lord].offers.length,5)
      while(r.phase==='draft')assert.ok(expire(r,r.deadline))
    }
    const d=r.classic,ids=d.ps.map(p=>p.hero)
    assert.ok(ids.every(i=>poolIds(pool).includes(i)))
    assert.equal(new Set(ids.map(h=>officers[h].person)).size,n)
    assert.ok(ids.filter(h=>officers[h].group===3).length<=(pool.cap||n))
    assert.deepEqual(replayClassic(d),d)
    r.phase='end';r.deadline=0
    act(r,0,'again')
    assert.deepEqual(r.roster,readPool(pool,n))
    assert.equal(snapshot(r,0).allowHeroPick,manual)
  }
})
test('极小身份池只有四张候选，最后一人只有一张也可手动锁定',()=>{
  const r=room('100004',4,'甲')
  r.people.push(...['乙','丙','丁'].map(n=>guest(n)))
  act(r,0,'roster',{roster:{...standardPool(),active:[4]}})
  for(let i=1;i<4;i++)act(r,i,'ready')
  act(r,0,'start')
  const lord=r.selection.lord
  for(let k=0;k<4;k++){
    const i=(lord+k)%4,v=snapshot(r,i)
    assert.equal(v.draft.length,4-k)
    act(r,i,'choose',{hero:v.draft[0]})
  }
  assert.equal(r.phase,'classic')
  assert.equal(new Set(r.classic.ps.map(p=>p.hero)).size,4)
})
// 固定手牌，重新发出本席出牌询问。
function duel(names,hands){
  const d=newClassic(names.length,11,false,145)
  const deck=new Set(pack.keys())
  for(const [i,name] of names.entries()){
    const h=hero(name),hp=officers[h].hp
    Object.assign(d.ps[i],{hero:h,hp,max:hp,hand:hands[i].map(spec=>{
      const v=[...deck].find(c=>typeof spec==='string'?card(c)===spec:spec(c))
      assert.notEqual(v,undefined)
      deck.delete(v);return v
    })})
  }
  d.deck=[...deck]
  const use=(id,ids=[],targets=[])=>classicMove(d,d.wait.i,{id,ids,targets})
  d.tasks.unshift(d.wait.job)
  use('end')
  return {d,use,a:d.ps[0],b:d.ps[1],opts:()=>classicView(d,d.wait.i).opts}
}
test('SP 赵云龙胆触发冲阵，界孙权全手制衡多摸一张',()=>{
  const {a,b,use}=duel(['SP赵云','张飞'],[['闪'],['桃']])
  const peach=b.hand[0]
  use('龙胆',[a.hand[0]],[1])
  assert.deepEqual(a.hand,[peach]);assert.equal(b.hp,3)
  const sun=duel(['界孙权','张飞'],[['闪','杀'],[]])
  sun.use('制衡',[...sun.a.hand])
  assert.equal(sun.a.hand.length,3)
})
test('神赵云龙魂支持方块火杀、梅花闪、黑桃无懈与红桃回复',()=>{
  const suit=s=>v=>pack[v].suit===s&&card(v)==='杀'
  const x=duel(['神赵云','张飞'],[[suit('♦'),suit('♥')],[]])
  x.a.hp=1
  x.use('龙魂火杀',[x.a.hand[0]],[1])
  assert.equal(x.b.hp,3);assert.ok(x.d.log.some(l=>l.includes('火焰')))
  x.use('龙魂桃',[x.a.hand[0]])
  assert.equal(x.a.hp,2)
  const y=duel(['张飞','神赵云'],[['杀','无中生有'],[suit('♣'),suit('♠')]])
  y.use('card'+y.a.hand[0],[],[1])
  y.use('answer',[y.b.hand[0]])
  assert.equal(y.b.hp,2)
  y.use('card'+y.a.hand[0])
  y.use('counter',[y.b.hand[0]])
  assert.equal(y.a.hand.length,0)
})
test('攻心仅操作者能看对方手牌，限定技及大雾在序列化后保留',()=>{
  const x=duel(['神吕蒙','张飞'],[[],[v=>pack[v].suit==='♥','酒']])
  x.use('攻心',[],[1])
  assert.deepEqual(classicView(x.d,0).inspected,x.b.hand)
  assert.equal(classicView(x.d,1).inspected,undefined)
  assert.equal(classicView(x.d,1).opts.length,0)
  x.use('heart'+x.b.hand[0])
  assert.equal(x.b.hand.length,1)
  const y=duel(['神周瑜','张飞'],[[],[]])
  y.use('业炎',[],[1])
  assert.ok(!y.opts().some(o=>o.id==='业炎'))
  assert.equal(y.b.hp,3)
  const z=newClassic(2,hero('神诸葛亮'),false,1,false,undefined,2,presets.全开)
  classicMove(z,0,{id:'大雾',targets:[0]})
  const saved=JSON.parse(JSON.stringify(z))
  assert.deepEqual(saved.ps[0].marks,{星:6,大雾:1})
  assert.deepEqual(saved.ps[0].marks,replayClassic(saved).ps[0].marks)
})
test('全部 82 张逐一带人机演练，完整结算、验牌和回放',()=>{
  for(const h of allHeroIds){
    const n=[2,3,5,8,12][h%5],d=newClassic(n,h,false,355+h,false,undefined,2,presets.全开)
    while(!d.winner){
      assert.ok(d.wait&&d.actions.length<5000,officers[h].name)
      const i=d.wait.i
      classicMove(d,i,autoClassic(classicView(d,i),false,['normal','hard','easy'][h%3]))
    }
    const ids=[...d.deck,...d.bin,...d.pool,...d.ps.flatMap(p=>[...p.gear,...p.hand,...p.delay])]
    assert.equal(ids.length,pack.length)
    assert.equal(new Set(ids).size,ids.length)
    assert.deepEqual(replayClassic(d),d)
  }
})

test('保底将重新可用时补回保底，保留本人预选和换将余量',()=>{
  const r=room('214365',2,'甲')
  r.people.push(guest('乙'))
  act(r,0,'roster',{roster:{...only('曹操','刘备','张飞','SP马超'),guarantee:2,redraws:2}})
  const sp=hero('SP马超')
  assert.ok(snapshot(r,0).draft.includes(sp))
  act(r,1,'choose',{hero:sp})
  const reduced=snapshot(r,0)
  assert.equal(reduced.redraws,0)
  assert.ok(!reduced.draft.includes(sp))
  act(r,0,'choose',{hero:reduced.draft[0]})
  r.people.splice(1,1)
  dealOffers(r)
  const after=snapshot(r,0)
  assert.ok(after.draft.includes(sp)&&after.draft.includes(after.pick))
  assert.equal(after.redraws,2)
})
