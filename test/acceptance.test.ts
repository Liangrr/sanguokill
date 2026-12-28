import {test} from 'node:test'
import assert from 'node:assert/strict'
import {heroes} from '../shared/book.ts'
import {pack,newClassic,classicMove,classicView,card,roles,distance,replayClassic,autoClassic} from '../shared/classic.ts'
import type {Classic} from '../shared/classic.ts'

const id=(n:string,k=0)=>pack.map((_,i)=>i).filter(i=>card(i)===n)[k]
const move=(d:Classic,action:string,ids:number[]=[],targets:number[]=[])=>classicMove(d,d.wait!.i,{id:action,ids,targets})
function play(d:Classic,n:string,...targets:number[]){
  const c=d.ps[d.turn].hand.find(v=>card(v)===n)
  assert.notEqual(c,undefined)
  move(d,'card'+c,[],targets)
}
// Isolate the rule under test by giving seats known hands before the play window.
function setup(hands:string[][],prepare?:(d:Classic)=>void){
  const d=newClassic(5,11,false,107)
  const draw=pack.map((_,i)=>i)
  d.ps.forEach((p,i)=>{
    p.hero=[11,9,14,16,17][i];p.role=roles(5)[i]
    p.hp=p.max=4
    p.hand=(hands[i]??[]).map(n=>{
      const j=draw.findIndex(v=>card(v)===n)
      assert.ok(j>=0)
      return draw.splice(j,1)[0]
    })
  })
  prepare?.(d)
  d.deck=draw.filter(c=>!d.ps.some(p=>p.delay.includes(c)||p.gear.includes(c)))
  d.tasks.unshift(d.wait!.job);move(d,'end')
  return d
}
test('T01 五人身份分配、主公加体力、准备阶段每人四张牌',()=>{
  const d=newClassic(5,10,false,22)
  assert.deepEqual(d.ps.map(p=>p.role).sort(),roles(5).sort())
  assert.equal(d.ps[0].max,heroes[10].hp+1)
  assert.equal(d.phase,'准备')
  assert.ok(d.ps.every(p=>p.hand.length===4))
})
test('T02 第二张杀被拒绝，手牌和状态不变',()=>{
  const d=setup([['杀','杀']]);play(d,'杀',1)
  const before=structuredClone(d)
  assert.throws(()=>play(d,'杀',1),/次数已用完/)
  assert.deepEqual(d,before)
})
test('T03 装备诸葛连弩后可以再次出杀',()=>{
  const d=setup([['杀','诸葛连弩','杀']])
  play(d,'杀',1);play(d,'诸葛连弩');play(d,'杀',1)
  assert.equal(d.ps[1].hp,2)
})
test('T04 闪抵消，贯石斧可弃两张强制命中',()=>{
  const d=setup([['贯石斧','杀','闪','桃'],['闪']])
  play(d,'贯石斧');play(d,'杀',1);move(d,'answer',d.ps[1].hand)
  assert.equal(d.ps[1].hp,4)
  move(d,'axe',d.ps[0].hand)
  assert.equal(d.ps[1].hp,3)
})
for(const [key,name] of [['T05','杀'],['T06','顺手牵羊']]){
  test(key+' '+name+'拒绝距离为二的目标',()=>{
    const d=setup([[name],[],['闪']])
    assert.equal(distance(d,0,2),2)
    assert.ok(!d.wait!.opts.find(o=>o.label===name)?.targets.includes(2))
    assert.throws(()=>play(d,name,2))
  })
}
test('T07 无桃阵亡，公开身份并清空三区',()=>{
  const d=setup([['杀'],['杀']],d=>{
    const p=d.ps[1];p.hp=1;p.gear=[id('赤兔')];p.delay=[id('乐不思蜀')]
  })
  play(d,'杀',1)
  const u=classicView(d,2).ps[1]
  assert.ok(u.dead);assert.equal(u.role,'忠臣')
  assert.equal(u.count+u.gear.length+u.delay.length,0)
})
test('T08 击杀反贼摸三张',()=>{
  const d=setup([['杀']])
  d.ps[1].role='反贼';d.ps[2].role='忠臣';d.ps[1].hp=1
  const top=d.deck.slice(0,3);play(d,'杀',1)
  assert.deepEqual(d.ps[0].hand,top)
})
test('T09 主公误杀忠臣，判定区保留',()=>{
  const d=setup([['杀','杀']],d=>{
    d.ps[1].hp=1;d.ps[0].gear=[id('青釭剑')];d.ps[0].delay=[id('闪电')]
  })
  play(d,'杀',1)
  assert.equal(d.ps[0].gear.length+d.ps[0].hand.length,0)
  assert.deepEqual(d.ps[0].delay,[id('闪电')])
})
test('T10 清除反贼及内奸后主忠同胜',()=>{
  const d=setup([['杀']],d=>{d.ps[2].dead=d.ps[3].dead=true;d.ps[4].hp=1})
  play(d,'杀',4);assert.equal(d.winner,'主公与忠臣')
})
test('T11 主公阵亡且内奸独活',()=>{
  const d=setup([[],[],[],[],['杀']],d=>{
    d.ps[1].dead=d.ps[2].dead=d.ps[3].dead=true;d.ps[0].hp=1
  })
  move(d,'end');play(d,'杀',0);assert.equal(d.winner,'内奸')
})
test('T12 判定区后进先出',()=>{
  const d=setup([],d=>d.ps[1].delay=[id('乐不思蜀'),id('兵粮寸断')])
  move(d,'end')
  assert.deepEqual(d.events?.filter(e=>e.judge).map(e=>e.name),['兵粮寸断','乐不思蜀'])
})
test('T13 连锁两张无懈恢复原效果',()=>{
  const d=setup([['无中生有'],['无懈可击'],['无懈可击']])
  play(d,'无中生有')
  move(d,'counter',[id('无懈可击')])
  assert.ok(classicView(d,3).window?.negated)
  move(d,'counter',[id('无懈可击',1)])
  assert.equal(d.ps[0].hand.length,2)
})
test('T14 闪电未命中移至下家',()=>{
  const d=setup([],d=>d.ps[1].delay=[id('闪电')])
  d.deck.unshift(d.deck.splice(d.deck.findIndex(i=>pack[i].red),1)[0])
  move(d,'end')
  assert.deepEqual(d.ps[2].delay,[id('闪电')])
})
test('T15 牌堆抽空，洗回弃牌继续摸牌',()=>{
  const d=setup([])
  d.bin=d.deck.splice(0)
  move(d,'end')
  assert.equal(d.bin.length,0);assert.equal(d.ps[1].hand.length,2)
  assert.equal(d.deck.length,pack.length-2)
})
test('五谷丰登逐席共享、仅当前玩家操作，抵消一席，余牌弃置',()=>{
  const d=setup([['五谷丰登'],['无懈可击']])
  play(d,'五谷丰登')
  const pool=[...d.pool]
  assert.equal(pool.length,5)
  move(d,'pass')
  for(let i=0;i<5;i++){
    const v=classicView(d,i)
    assert.deepEqual(v.harvest?.cards,pool)
    assert.equal(v.opts.length,i===0?1:0)
    for(const k of ['actions','rng','seed','tasks','deck'])assert.ok(!(k in v))
  }
  assert.throws(()=>classicMove(d,1,{id:'pick',ids:[pool[0]]}))
  move(d,'pick',[pool[0]])
  move(d,'counter',[id('无懈可击')])
  assert.equal(d.wait!.i,2)
  assert.equal(classicView(d,3).harvest!.taken[pool[0]],0)
  assert.throws(()=>move(d,'pick',[pool[0]]))
  for(let i=1;i<=3;i++)move(d,'pick',[pool[i]])
  assert.ok(d.bin.includes(pool[4]));assert.equal(d.pool.length,0)
  assert.equal(classicView(d,1).harvest,null)
})
test('铁索连环重铸不询问无懈，不会横置',()=>{
  const d=setup([['铁索连环'],['无懈可击']])
  const top=d.deck[0]
  move(d,'重铸',[id('铁索连环')])
  assert.deepEqual(d.ps[0].hand,[top]);assert.ok(!d.ps.some(p=>p.linked))
  assert.equal(d.wait?.job.k,'play')
})
test('回到主公才计新轮，回合与轮数独立',()=>{
  const d=setup([])
  for(let n=1;n<=5;n++){
    move(d,'end')
    assert.equal(d.round,n===5?2:1)
  }
})
test('种子与操作序列可恢复中间决策和最终状态',()=>{
  const d=newClassic(8,undefined,false,139)
  for(let n=0;n<100&&!d.winner;n++){
    const i=d.wait!.i;classicMove(d,i,autoClassic(classicView(d,i)))
  }
  assert.deepEqual(replayClassic(d),d)
  assert.equal(replayClassic(d,3).actions!.length,3)
})
