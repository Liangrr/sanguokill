import {test} from 'node:test'
import assert from 'node:assert/strict'
import {card,autoClassic,classicView,pack} from '../shared/classic.ts'
import {setup} from './combat-fixture.mjs'

function best(s,level='expert'){
  const v=s.view(),clone=structuredClone(v)
  const action=autoClassic(v,false,level)
  assert.deepEqual(v,clone)
  return action
}
function side(s){s.p[0].role='农民';s.p[1].role='地主';s.p[2].role='农民';return s}
const black=c=>card(c)==='杀'&&!pack[c].red
const red=c=>card(c)==='杀'&&pack[c].red
const act=(s,name,ts=[])=>s.move(s.view().opts.find(o=>o.label===name).id,[],ts)
test('61 专家已知藤甲增伤会穿过友方橘时避免火杀',()=>{
 const s=side(setup(['吕蒙','刘备','张飞'],[['火杀']],[[],['藤甲']],[],[{},{},{橘:1}]))
 s.p[1].linked=s.p[2].linked=true
 assert.equal(best(s).id,'end')
})
test('62 专家识别狂风使传导伤害穿过自己的橘',()=>{
 const s=setup(['吕蒙','刘备'],[['火杀']],[],[],[{橘:1},{狂风:1}])
 s.p[0].linked=s.p[1].linked=true
 assert.equal(best(s).id,'end')
})
test('63 白银狮子截断伤害时专家允许安全传导',()=>{
 const s=setup(['吕蒙','刘备'],[['火杀']],[[],['白银狮子']],[],[{橘:1},{狂风:1}])
 s.d.drunk=true;s.p[0].linked=s.p[1].linked=true
 assert.equal(best(s).id,'card'+s.p[0].hand[0])
})
test('64 专家保留唯一防御闪，不发动无收益的龙胆',()=>{
 const s=setup(['赵云','刘备'],[['闪']])
 assert.equal(best(s).id,'end')
})
test('65 专家用无前穿透空手敌人的仁王盾',()=>{
 const s=setup(['神吕布','刘备'],[[black]],[[],['仁王盾']],[],[{暴怒:2}])
 assert.equal(best(s).id,'无前')
 s.move('无前')
 assert.equal(best(s).id,'card'+s.p[0].hand[0])
})
test('66 专家不会用无前攻击大雾免疫的敌人',()=>{
 const s=setup(['神吕布','刘备'],[['杀'],['闪']],[],[],[{暴怒:2},{大雾:1}])
 assert.equal(best(s).id,'end')
})
test('67 因普通杀无效而改选雷杀穿透大雾',()=>{
 const s=setup(['吕蒙','刘备'],[['杀','雷杀']],[],[],[{},{大雾:1}])
 assert.equal(best(s).id,'card'+s.p[0].hand[1])
})
test('68 识别青釭剑无视藤甲，允许普通杀',()=>{
 const s=setup(['吕蒙','张飞'],[['杀']],[['青釭剑'],['藤甲']])
 assert.equal(best(s).id,'card'+s.p[0].hand[0])
})
test('69 放逐优先翻回背面朝上的队友',()=>{
 const s=side(setup(['曹丕','张飞','孙权'],[['闪电']],[],[2]))
 s.p[2].flipped=true
 const move=best(s)
 assert.equal(move.id,'放逐');assert.deepEqual(move.targets,[2])
})
test('70 避免放逐已翻面的敌人令其获得额外行动',()=>{
 const s=setup(['曹丕','张飞'],[['闪电']],[],[2])
 s.p[1].flipped=true
 assert.equal(best(s).id,'end')
})
test('71 体力仅一点且无救援时不发动强袭',()=>{
 assert.equal(best(setup(['典韦','刘备'],[[]],[],[1])).id,'end')
})
test('72 不损失体力对大雾目标强袭',()=>{
 assert.equal(best(setup(['典韦','刘备'],[[]],[],[],[{},{大雾:1}])).id,'end')
})
test('73 仁王盾抵挡黑杀时优先红杀',()=>{
 const s=setup(['张飞','刘备'],[[black,red]],[[],['仁王盾']])
 assert.equal(best(s).id,'card'+s.p[0].hand[1])
})
test('74 专家不用最后的桃发动武圣攻击满血目标',()=>{
 const s=setup(['关羽','张飞'],[[v=>pack[v].red&&card(v)==='桃']])
 assert.equal(best(s).id,'end')
})
test('75 决斗濒死时不向敌人交出救命桃',()=>{
 const s=setup(['张飞','刘备'],[['决斗','桃']],[],[4,1])
 act(s,'决斗',[1]);assert.equal(s.view().stage,'rescue')
 assert.equal(best(s).id,'pass')
})
test('76 同阵营即将阵亡时愿意交出救命桃',()=>{
 const s=setup(['张飞','孙权','刘备'],[['决斗'],[],['桃']],[],[4,1])
 act(s,'决斗',[1]);assert.equal(best(s).id,'save')
})
test('77 专家使用鬼才将友军的闪电改为安全花色',()=>{
 const s=setup(['司马懿','张飞'],[['闪'],[]])
 const v=s.view()
 v.stage='result';v.window={name:'闪电',by:0,target:0,judging:pack.findIndex(c=>c.suit==='♠'&&c.rank===6)}
 v.opts=[{id:'change',ids:v.hand,targets:[],min:1,lo:0},{id:'pass',ids:[],targets:[],min:0,lo:0}]
 assert.equal(autoClassic(v,false,'expert').id,'change')
})
test('78 不会自动出无懈抵消自己的无中生有',()=>{
 const s=setup(['张飞','孙权'],[['无中生有','无懈可击']])
 act(s,'无中生有');assert.equal(best(s).id,'pass')
})
test('79 敌方反制自己的无中生有时专家会再反制',()=>{
 const s=setup(['张飞','孙权'],[['无中生有','无懈可击'],['无懈可击']])
 act(s,'无中生有');s.move('pass');s.move('counter',[...s.p[1].hand])
 assert.equal(best(s).id,'counter')
})
test('80 调整未公开身份与对手暗牌花色不改变专家决策',()=>{
 const s=setup(['张飞','孙权','刘备','曹操','孙尚香'],[['雷杀','决斗'],['闪'],['杀'],['酒'],['桃']])
 const a=best(s)
 ;[s.p[1].role,s.p[2].role]=[s.p[2].role,s.p[1].role]
 ;[s.p[2].hand,s.p[3].hand]=[s.p[3].hand,s.p[2].hand]
 assert.deepEqual(best(s),a)
 assert.ok(classicView(s.d,0).ps.slice(1).every(p=>!p.hand&&!p.role))
})
