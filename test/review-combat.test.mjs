import {test} from 'node:test'
import assert from 'node:assert/strict'
import {card,pack,classicView,classicMove} from '../shared/classic.ts'
import {setup} from './combat-fixture.mjs'

const top=(d,predicate)=>{
 const i=d.deck.findIndex(predicate)
 assert.notEqual(i,-1)
 d.deck.unshift(...d.deck.splice(i,1))
}
const red=i=>pack[i].red,black=i=>!red(i)
const use=(s,name,targets=[])=>s.move(s.view().opts.find(o=>o.label===name).id,[],targets)
const hits=s=>s.p.map(p=>p.max-p.hp)
for(const [no,hero,name] of [[41,'神刘备','龙怒'],[42,'SP曹仁','伪溃']]){
 test(no+' '+name+'的虚拟杀也受袁术同疾限制',()=>{
   const s=setup([hero,'袁术','张飞','孙权'],[['闪'],Array(5).fill('杀'),['桃'],['酒']])
   const o=s.view().opts.find(o=>o.id===name)
   assert.deepEqual(o.targets,[1])
   assert.throws(()=>s.move(name,o.min?[...s.p[0].hand]:[],[2]))
 })
}
test('43 同疾不干预攻击范围外的龙怒目标',()=>{
 const s=setup(['神刘备','张飞','袁术','孙权'],[['闪'],[],Array(5).fill('杀')])
 assert.ok(s.view().opts.find(o=>o.id==='龙怒').targets.includes(1))
})
test('44 身份局龙怒不消耗普通杀次数，酒仅影响下一张杀',()=>{
 const s=setup(['神刘备','张飞','袁术','孙权'],[['酒','闪','杀']])
 use(s,'酒');s.move('龙怒',[s.p[0].hand[0]],[1])
 assert.ok(!s.d.drunk&&s.d.attacks===0)
 use(s,'杀',[1]);assert.equal(hits(s)[1],3)
})
test('45 界关羽回合外用武圣响应南蛮入侵触发义绝',()=>{
 const s=setup(['张飞','界关羽'],[['南蛮入侵'],['闪']])
 use(s,'南蛮入侵')
 s.move('answer',[...s.p[1].hand])
 assert.equal(s.p[1].hand.length,1)
 assert.ok(s.view().usedBy[1].includes('义绝'))
})
test('46 界关羽同回合用两次武圣只补一张牌',()=>{
 const s=setup(['张飞','界关羽'],[['南蛮入侵','南蛮入侵'],Array(2).fill(c=>red(c)&&card(c)==='闪')])
 const ids=[...s.p[1].hand]
 for(const id of ids){use(s,'南蛮入侵');s.move('answer',[id])}
 assert.equal(s.p[1].hand.length,1)
 assert.equal(s.d.events.filter(e=>e.name==='义绝').length,1)
})
test('47 界关羽用实体红杀响应不误触发武圣',()=>{
 const s=setup(['张飞','界关羽'],[['南蛮入侵'],[c=>red(c)&&card(c)==='杀']])
 use(s,'南蛮入侵');s.move('answer',[...s.p[1].hand])
 assert.equal(s.p[1].hand.length,0)
})
test('48 红色八卦阵视为打闪，触发张角雷击',()=>{
 const s=setup(['张飞','张角'],[['杀']],[[],['八卦阵']])
 top(s.d,red);use(s,'杀',[1]);s.move('armor')
 assert.deepEqual(hits(s),[1,0])
 assert.ok(s.d.events.some(e=>e.name==='雷击'))
})
test('49 判定失败后使用实体闪仅反击一次',()=>{
 const s=setup(['张飞','张角'],[['杀'],['闪']],[[],['八卦阵']])
 top(s.d,black);use(s,'杀',[1]);s.move('armor')
 s.move('answer',[...s.p[1].hand])
 assert.deepEqual(hits(s),[1,0])
 assert.equal(s.d.events.filter(e=>e.name==='雷击').length,1)
})
test('50 界赵云回合外红色八卦阵触发涯角',()=>{
 const s=setup(['张飞','界赵云'],[['杀']],[[],['八卦阵']])
 top(s.d,red);use(s,'杀',[1]);s.move('armor')
 assert.equal(s.p[1].hand.length,1)
})
test('51 青釭剑跳过八卦阵，不产生雷击',()=>{
 const s=setup(['张飞','张角'],[['杀']],[['青釭剑'],['八卦阵']])
 top(s.d,red);use(s,'杀',[1]);assert.deepEqual(hits(s),[0,1])
})
test('52 无双两次红色八卦判定逐次触发打闪效果',()=>{
 const s=setup(['吕布','张角'],[['杀']],[[],['八卦阵']])
 use(s,'杀',[1])
 for(let i=0;i<2;i++){top(s.d,red);s.move('armor')}
 assert.deepEqual(hits(s),[2,0])
})
test('53 八卦阵以鬼才改判后的颜色决定雷击',()=>{
 const s=setup(['张飞','张角','司马懿'],[['杀'],[],[red]],[[],['八卦阵']])
 top(s.d,black);use(s,'杀',[1]);s.move('armor')
 s.move('change',[...s.p[2].hand])
 assert.equal(hits(s)[0],1)
})
test('54 青龙偃月刀追击保留火杀属性和藤甲增伤',()=>{
 const s=setup(['张飞','黄盖'],[['雷杀','火杀'],['闪']],[['青龙偃月刀'],['藤甲']])
 use(s,'雷杀',[1]);s.move('answer',[...s.p[1].hand]);s.move('answer',[...s.p[0].hand])
 assert.deepEqual(hits(s),[0,2])
})
test('55 攻心仅让操作者看到对方手牌，放弃不弃牌',()=>{
 const s=setup(['神吕蒙','孙权','吕蒙'],[[],[c=>pack[c].suit==='♥','闪']])
 s.move('攻心',[],[1])
 assert.deepEqual(s.view().inspected,s.p[1].hand)
 assert.equal(classicView(s.d,2).inspected,undefined)
 s.move('pass');assert.equal(s.p[1].hand.length,2)
})
test('56 五谷丰登对单席被抵消后余牌进入弃牌堆',()=>{
 const s=setup(['张飞','孙权','吕蒙'],[['五谷丰登'],['无懈可击']])
 use(s,'五谷丰登');s.move('counter',[...s.p[1].hand])
 assert.equal(s.view().actor,1)
 const cards=[...s.d.pool]
 s.move('pick',[cards[1]]);s.move('pick',[cards[2]])
 assert.ok(!s.d.harvest&&!s.d.pool.length&&s.d.bin.includes(cards[0]))
})
test('57 无懈反制恢复五谷，不重复发公共牌',()=>{
 const s=setup(['张飞','孙权'],[['五谷丰登','无懈可击'],['无懈可击']])
 use(s,'五谷丰登');const cards=[...s.d.pool]
 s.move('counter',[...s.p[0].hand]);s.move('counter',[...s.p[1].hand])
 assert.deepEqual(s.d.pool,cards);assert.equal(s.view().actor,0)
})
test('58 寒冰剑的第二次暗选可在断线还原后继续',()=>{
 const s=setup(['张飞','孙权'],[['杀'],['杀','酒']],[['寒冰剑']])
 use(s,'杀',[1]);s.move('yes');s.move('back1')
 const d=JSON.parse(JSON.stringify(s.d))
 assert.equal(classicView(d,0).taking.remaining,1)
 classicMove(d,0,{id:'back0'})
 assert.ok(!d.ps[1].hand.length&&d.ps[1].hp===d.ps[1].max)
})
test('59 自己火攻自己只允许展示仍在手中的牌并可放弃',()=>{
 const s=setup(['张飞','孙权'],[['火攻','杀']])
 use(s,'火攻',[0])
 assert.deepEqual(s.view().opts[0].ids,s.p[0].hand)
 s.move('show',[...s.p[0].hand]);s.move('pass')
 assert.equal(s.p[0].hand.length,1);assert.equal(hits(s)[0],0)
})
test('60 神赵云龙魂梅花闪保留同一张牌仅消耗一次',()=>{
 const s=setup(['张飞','神赵云'],[['杀'],[v=>pack[v].suit==='♣'&&card(v)==='杀']])
 const c=s.p[1].hand[0]
 use(s,'杀',[1]);s.move('answer',[c])
 assert.deepEqual(hits(s),[0,0])
 assert.equal(s.d.bin.filter(v=>v===c).length,1)
})
