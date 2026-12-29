import assert from 'node:assert/strict'
import {test} from 'node:test'
import {card,pack,classicMove,classicView,autoClassic} from '../shared/classic.ts'
import {officers} from '../shared/book.ts'
const hero=name=>officers.findIndex(h=>h.name===name)
const diamondFlash=v=>pack[v].suit==='♦'&&card(v)==='闪'
import {setup} from './combat-fixture.mjs'

test('琴音同批濒死，包含双亡、救援和单方存活',()=>{
  for(const [hp,hand,expected] of [[[1,1],[],'和局'],[[1,2],[],'后手'],[[1,1],['酒'],'后手']]){
    const {d,p,move}=setup(['神周瑜','张飞'],[['杀','闪','杀'],hand],[],hp)
    move('end');move('discard',p[0].hand.slice(0,2));move('down')
    if(hand.length){assert.equal(d.wait.i,1);move('save',[p[1].hand[0]])}
    assert.equal(d.winner,expected)
    assert.ok(p.every(t=>t.hp>0||t.dead))
  }
})
test('对决终局前结算武魂和二次濒死',()=>{
  for(const hp of [2,3]){
    const {d,p,move}=setup(['张飞','神关羽'],[['杀'],[]],[],[hp,1])
    move('card'+p[0].hand[0],[],[1])
    assert.equal(p[0].hp,hp-2)
    assert.equal(d.winner,hp>2?'先手':'和局')
  }
})
test('激将代出龙魂方块保留火属性，藤甲增伤',()=>{
  const {p,move}=setup(['刘备','张飞','神赵云','黄忠'],[[],[],[diamondFlash]],[[],['藤甲']])
  move('激将',[],[1]);move('answer',[p[2].hand[0]])
  assert.equal(p[1].hp,2)
})
test('无前状态只投影给出牌人，杀穿透藤甲',()=>{
  const {d,p,move,view}=setup(['神吕布','张飞'],[['杀'],[]],[[],['藤甲']],[],[{暴怒:2}])
  move('无前');assert.ok(view().piercing);assert.ok(!classicView(d,1).piercing)
  move('card'+p[0].hand[0],[],[1]);assert.equal(p[1].hp,3)
})
import {room,guest,command,snapshot,dealOffers} from '../shared/room.ts'
import {presets,readPool,weighted} from '../shared/pool.ts'
let seq=0
function send(r,i,type,x={}){command(r,i,{type,id:String(seq++),key:r.key,...x},100)}
test('加权、候选保底、换将与刷新不增加次数或时限',()=>{
  const weights=Array(16).fill(1);weights[2]=5
  const roster=readPool({...presets.混合场,weights,guarantee:2,redraws:2},8)
  assert.equal(weighted(roster,[0,hero('SP赵云')],n=>{assert.equal(n,6);return 2}),hero('SP赵云'))
  assert.throws(()=>readPool({...roster,weights:[0]},8))
  assert.throws(()=>readPool({...roster,redraws:4},8))
  assert.throws(()=>readPool({...roster,guarantee:9},8))
  const r=room('100007',8,'甲')
  while(r.people.length<8)r.people.push(guest('乙',false))
  send(r,0,'roster',{roster})
  r.people.forEach(u=>u.ready=true);send(r,0,'start')
  const i=r.selection.lord,deadline=r.deadline
  for(let n=2;n>=0;n--){
    const s=snapshot(JSON.parse(JSON.stringify(r)),i)
    assert.equal(s.redraws,n);assert.equal(s.deadline,deadline)
    assert.ok(s.draft.some(h=>officers[h].group===2))
    if(n)send(r,i,'redraw')
  }
  assert.throws(()=>send(r,i,'redraw'))
  send(r,i,'choose',{hero:r.people[i].offers[0]})
  for(const u of r.people.filter(u=>u.pick==null))assert.ok(u.offers.some(h=>officers[h].group===2))
})
test('全池自选排除占用人物，禁将和随机开局遵循同一配置',()=>{
  const r=room('100008',2,'甲')
  r.people.push(guest('乙'))
  send(r,0,'roster',{roster:{...presets.全开,free:true,bans:[0]}})
  assert.equal(snapshot(r,0).draft.length,81)
  send(r,0,'choose',{hero:hero('神赵云')})
  assert.ok(snapshot(r,1).draft.every(h=>officers[h].person!=='赵云'))
  assert.throws(()=>send(r,1,'redraw'))
  send(r,0,'heroPick',{allowHeroPick:false});dealOffers(r)
  assert.ok(!snapshot(r,0).draft)
})

test('专家会放弃可能沿铁索误伤自己的火杀，并可改用普通杀',()=>{
  const {p,view}=setup(['张飞','赵云'],[['火杀','杀'],[]])
  p[0].linked=p[1].linked=true
  const v=view(),a=autoClassic(v,false,'expert')
  assert.equal(v.opts.find(o=>o.id===a.id).label,'杀')
  assert.deepEqual(a.targets,[1])
})
test('专家将唯一的闪留作防守，不用龙胆主动出杀',()=>{
  const {view}=setup(['赵云','张飞'],[['闪'],[]])
  const v=view()
  assert.ok(v.opts.some(o=>o.label.startsWith('龙胆')))
  assert.equal(autoClassic(v,false,'expert').id,'end')
})
test('回合技能状态包含副将与其他座位的一次性被动，不把内部标志显示成技能',()=>{
  const {d,p,view}=setup(['神吕布','张飞'])
  p[0].second=hero('孙权')
  p[1].second=hero('小乔')
  d.used=['无前','制衡','天香@1','打出杀']
  assert.deepEqual(view().usedBy,[['无前','制衡'],['天香']])
})

const dark=c=>card(c)==='杀'&&!pack[c].red
const light=c=>card(c)==='杀'&&pack[c].red
test('丈八蛇矛区分双黑、双红和混色，仁王盾只抵挡黑杀',()=>{
  for(const [h,n] of [[[dark],0],[[light],1],[[dark,dark],0],[[light,light],1],[[dark,light],1]]){
    const {p,move}=setup(['张飞','吕蒙'],[h,[]],[['丈八蛇矛'],['仁王盾']])
    const cards=[...p[0].hand],before=p[1].hp
    move(h.length===2?'丈八蛇矛':'card'+cards[0],h.length===2?cards:[],[1])
    assert.equal(before-p[1].hp,n)
  }
})
test('方天画戟对最后手牌的实体杀和转化杀生效，武圣消耗装备不加目标',()=>{
  const peach=c=>card(c)==='桃'&&pack[c].suit==='♥'
  for(const [name,cost,id] of [['张飞','杀','杀'],['赵云','闪','龙胆'],['关羽',peach,'武圣'],['神关羽',peach,'武神'],['神赵云',diamondFlash,'龙魂']]){
    const {p,view,move}=setup([name,'刘备','吕蒙','黄盖'],[[cost]],[['方天画戟']])
    const o=view().opts.find(o=>o.label.split(' · ')[0]===id)
    assert.equal(o.hi,3,name)
    move(o.id,o.min?[...p[0].hand]:[],[1,2,3])
    assert.ok(p.slice(1).every(t=>t.hp===t.max-1),name)
  }
  const {view,p}=setup(['关羽','刘备','吕蒙','黄盖'],[['闪']],[['方天画戟',c=>pack[c].red&&card(c)!=='桃']])
  const o=view().opts.find(o=>o.label.startsWith('武圣')&&o.ids[0]===p[0].gear[1])
  assert.equal(o.hi,1)
})

test('孙策激昂只为双红丈八补牌，双黑和混色不触发',()=>{
  for(const [hand,n] of [[[light,light],1],[[dark,light],0],[[dark,dark],0]]){
    const {p,move}=setup(['孙策','吕蒙'],[hand,[]],[['丈八蛇矛']])
    move('丈八蛇矛',[...p[0].hand],[1])
    assert.equal(p[0].hand.length,n)
  }
})
test('借刀与激将代出的双黑丈八均被仁王盾抵挡，混色正常造成伤害',()=>{
  for(const trick of [false,true])for(const mixed of [false,true]){
    const {p,view,move}=setup(['刘备','赵云','黄盖','吕蒙'],[trick?['借刀杀人']:[],[dark,mixed?light:dark]],[[],['丈八蛇矛'],[],['仁王盾']])
    move(trick?view().opts.find(o=>o.label==='借刀杀人').id:'激将',[],trick?[1,3]:[3])
    move('spear',[...p[1].hand])
    assert.equal(p[3].max-p[3].hp,Number(mixed))
  }
})
test('誓仇与方天画戟的额外目标叠加，重复目标仍拒绝',()=>{
  const {p,view,move}=setup(['SP马超','吕蒙','刘备','黄盖','赵云','关羽'],[['杀']],[['方天画戟']],[4])
  const o=view().opts.find(o=>o.label==='杀')
  assert.equal(o.hi,4)
  assert.throws(()=>move(o.id,[],[1,1,2,3]))
  move(o.id,[],[1,2,3,4])
  assert.deepEqual(p.slice(1).map(t=>t.max-t.hp),[1,1,1,1,0])
})

test('同名不同版司马懿依次改判，筹谋获得上一次判定牌，恢复后不重复询问',()=>{
  for(const skip of [true,false]){
    const {d,p,move,view}=setup(['张飞','司马懿','界司马懿'],[['杀'],[dark],[light]],[[],['八卦阵']])
    move('card'+p[0].hand[0],[],[1]);move('armor')
    assert.equal(view().actor,1)
    const original=view().window.judging,prior=p[1].hand[0],last=p[2].hand[0]
    if(skip)move('pass');else move('change',[prior])
    const copy=JSON.parse(JSON.stringify(d))
    assert.equal(copy.wait.i,2)
    assert.equal(classicView(copy,2).window.judging,skip?original:prior)
    classicMove(copy,2,{id:'change',ids:[last]})
    assert.equal(copy.ps[1].hp,copy.ps[1].max)
    assert.deepEqual(copy.ps[2].hand,[skip?original:prior])
    assert.equal(copy.wait.job.k,'play')
    assert.equal(copy.bin.filter(c=>c===last).length,1)
  }
})

test('专家的龙怒避开连环自伤，狂风保留至能配合火攻时',()=>{
  const {p,view}=setup(['神刘备','吕蒙'],[['闪','闪'],[]])
  p[0].linked=p[1].linked=true
  assert.equal(autoClassic(view(),false,'expert').id,'end')
  p[0].linked=false
  assert.equal(autoClassic(view(),false,'expert').id,'龙怒')
  const g=setup(['神诸葛亮','黄盖'],[[],[]],[],[],[{星:5}])
  g.move('大雾',[],[0])
  assert.equal(autoClassic(g.view(),false,'expert').id,'end')
})
test('只有友方的延时锦囊可拆时，专家选择拆乐，保留友方手牌',()=>{
  const {d,p,view,move}=setup(['张飞','刘备','吕蒙','黄盖'],[['过河拆桥'],[],[],[]])
  p[1].attitude=2
  p[1].delay=[d.deck.splice(d.deck.findIndex(j=>card(j)==='乐不思蜀'),1)[0]]
  d.tasks.unshift(d.wait.job);move('end')
  const action=autoClassic(view(),false,'expert')
  assert.deepEqual(action.targets,[1])
  move(action.id,action.ids,action.targets)
  const chosen=autoClassic(view(),false,'expert')
  assert.equal(view().opts.find(o=>o.id===chosen.id).zone,'delay')
  move(chosen.id)
  assert.equal(p[1].delay.length,0)
})
