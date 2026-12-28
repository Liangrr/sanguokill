// Fixed hands protect the previous release's edge cases without opening a real room.
import {officers as heroes,heroIds,deputyId} from '../shared/book.ts'
import {newClassic,classicMove,classicView,autoClassic,card,pack,roles,distance,replayClassic} from '../shared/classic.ts'
import {command,room,guest,dealOffers,snapshot} from '../shared/room.ts'
import {test} from 'node:test'
import assert from 'node:assert/strict'

function fixture(seats){
  const game=newClassic(seats.length,11,false,145)
  const unused=new Set(pack.keys())
  const deal=name=>{
    const id=[...unused].find(k=>card(k)===name)
    assert.notEqual(id,undefined,'找不到 '+name)
    unused.delete(id)
    return id
  }
  for(const [i,[name,hand=[],gear=[],linked=false]] of seats.entries()){
    const hero=heroes.findIndex(h=>h.name===name)
    assert.ok(hero>=0,name)
    const role=roles(seats.length)[i]
    const max=heroes[hero].hp+Number(['主公','地主'].includes(role))
    Object.assign(game.ps[i],{hero,role,max,hp:max,hand:hand.map(deal),gear:gear.map(deal),linked})
  }
  game.log=[]
  game.deck=[...unused]
  // 重新计算当前出牌阶段的合法操作。
  assert.equal(game.wait.job.k,'play')
  game.tasks.unshift(game.wait.job)
  classicMove(game,0,{id:'end'})
  const view=()=>classicView(game,game.wait.i)
  const use=(id,ids=[],targets=[])=>classicMove(game,game.wait.i,{id,ids,targets})
  const play=(name,...targets)=>{
    const o=view().opts.find(o=>o.label===name&&o.fixed!==undefined)
    assert.ok(o,'无法使用 '+name)
    use(o.id,[],targets)
  }
  return {game,use,view,play,ps:game.ps}
}
const hua=heroes.findIndex(h=>h.name==='华雄'),yuan=heroes.findIndex(h=>h.name==='袁术')
test('新增武将有稳定编号，主将、头像候选和国战同势力双将一致',()=>{
  assert.deepEqual([deputyId,hua,yuan],[25,26,27])
  assert.equal(heroes[deputyId].name,'袁绍')
  assert.ok(!heroIds.includes(deputyId))
  assert.equal(new Set(heroIds).size,27)
  for(const id of heroIds){
    for(let n=2;n<=12;n++){
      const d=newClassic(n,id,false,n*13)
      assert.equal(d.ps[0].hero,id)
      assert.equal(d.ps[0].max,heroes[id].hp+Number(n>=3))
      if(n>=4&&n<=8){
        const g=newClassic(n,id,true,n*23)
        assert.equal(g.ps[0].hero,id)
        assert.ok(g.ps.every(p=>p.hero!==deputyId&&heroes[p.hero].team===heroes[p.second].team))
        assert.equal(new Set(g.ps.flatMap(p=>[p.hero,p.second])).size,2*n)
        if(n===8)assert.ok(g.ps.some(p=>p.second===deputyId))
      }
    }
  }
  for(const id of [hua,yuan]){
    const r=room('123456',3,'房主')
    r.people[0].offers=[0,1,id]
    dealOffers(r)
    assert.ok(snapshot(r,0).draft.includes(id))
    command(r,0,{type:'choose',key:r.key,id:'pick',hero:id})
    command(r,0,{type:'start',key:r.key,id:'start'})
    assert.equal(r.classic.ps[0].hero,id)
    assert.deepEqual(replayClassic(r.classic),r.classic)
  }
  assert.throws(()=>newClassic(5,undefined,false,1,false,[deputyId]),/选将无效/)
})
test('旧存档未写入将池版本时，仍用原 25 将洗牌和配将',()=>{
  for(const nation of [false,true]){
    const d=newClassic(8,undefined,nation,145,false,undefined,1)
    assert.equal(d.rosterVersion,undefined)
    assert.ok(d.ps.every(p=>p.hero<25))
    for(let n=0;n<18&&!d.winner;n++)classicMove(d,d.wait.i,autoClassic(classicView(d,d.wait.i)))
    const saved=JSON.parse(JSON.stringify(d))
    assert.deepEqual(JSON.parse(JSON.stringify(replayClassic(saved))),saved)
  }
})
test('妄尊仅主公准备阶段询问，接受后降低当回合上限，可弃至零，下回合恢复',()=>{
  const g=newClassic(5,yuan,false,1)
  assert.equal(g.wait.job.k,'wangzun')
  const pass=structuredClone(g)
  classicMove(pass,0,{id:'pass'})
  assert.equal(pass.ps[0].hand.length,6)
  assert.equal(classicView(pass,0).handLimit,5)
  classicMove(g,0,{id:'yes'})
  assert.equal(g.ps[0].hand.length,7)
  assert.deepEqual(g.ps[0].hand.slice(-2).map(card),['借刀杀人','诸葛连弩'])
  assert.equal(classicView(g,0).handLimit,4)
  assert.deepEqual(replayClassic(g),g)
  g.ps[0].hp=1
  classicMove(g,0,{id:'end'})
  assert.equal(g.wait.opts[0].min,7)
  classicMove(g,0,{id:'discard',ids:[...g.ps[0].hand]})
  assert.equal(classicView(g,0).handLimit,1)
  for(const n of [2,3,8])assert.notEqual(newClassic(n,yuan,n===8,4).wait.job.k,'wangzun')
})
test('其他席位的袁术可在主公摸牌前响应，只向本人显示妄尊选项',()=>{
  const d=newClassic(5,11,false,23)
  const i=d.wait.i
  assert.equal(d.ps[i].hero,yuan)
  assert.notEqual(i,0)
  assert.equal(d.wait.job.k,'wangzun')
  assert.equal(classicView(d,0).opts.length,0)
  assert.equal(autoClassic(classicView(d,i),true).id,'pass')
  classicMove(d,i,{id:'yes'})
  assert.equal(d.ps[i].hand.length,5)
  assert.equal(classicView(d,0).handLimit,d.ps[0].hp-1)
  assert.equal(classicView(d,i).handLimit,d.ps[i].hp)
  assert.equal(classicView(d,0).forcedTarget,i)
})
test('同疾按攻击范围和当前手牌限制普通杀、武圣与借刀，保留决斗，拒绝越权目标',()=>{
  const {ps,game,view,use}=fixture([['关羽',['杀','桃','决斗','借刀杀人']],['袁术',['桃','桃','桃','桃','桃']],['吕布',[],['麒麟弓']],['张飞']])
  const slash=view().opts.find(o=>o.label==='杀')
  assert.deepEqual(slash.targets,[1])
  assert.ok(view().opts.find(o=>o.label==='决斗').targets.includes(3))
  assert.deepEqual(view().opts.find(o=>o.label==='借刀杀人').links[2],[1])
  assert.deepEqual(view().opts.find(o=>o.label.startsWith('武圣')).targets,[1])
  assert.throws(()=>use(slash.id,[],[3]),/目标/)
  ps[1].hand.pop()
  game.tasks.unshift(game.wait.job);use('end')
  assert.ok(view().opts.find(o=>o.label==='杀').targets.includes(3))
  ps[1].hp=3
  ps[1].gear.push(pack.findIndex(c=>c.name==='的卢'))
  game.tasks.unshift(game.wait.job);use('end')
  assert.deepEqual(view().opts.find(o=>o.label==='杀').targets,[3])
})
test('耀武只由命中的红杀触发，攻击者能选回血或摸牌，满体力自动摸牌',()=>{
  for(const mode of ['heal','draw','full','black','dodge']){
    const {ps,view,use}=fixture([['张飞',['杀','杀']],['华雄',mode==='dodge'?['闪']:[]]])
    const attack=ps[0].hand.find(c=>pack[c].red===(mode!=='black'))
    if(mode!=='full')ps[0].hp--
    const hp=ps[0].hp
    use('card'+attack,[],[1])
    if(mode==='dodge')use('answer',[ps[1].hand[0]])
    if(mode==='heal'||mode==='draw'){
      assert.equal(view().stage,'yaowu')
      assert.equal(view().actor,0)
      assert.equal(autoClassic(view()).id,'heal')
      use(mode)
    }
    assert.equal(view().stage,'play')
    assert.equal(ps[1].hp,mode==='dodge'?6:5)
    assert.equal(ps[0].hp,hp+Number(mode==='heal'))
    assert.equal(ps[0].hand.length,['draw','full'].includes(mode)?2:1)
  }
})
test('耀武识别武圣的红牌及丈八蛇矛双红牌，混色不触发',()=>{
  for(const [name,hand,gear,expected] of [['关羽',['桃','桃'],[],1],['张飞',['桃','桃','桃','桃'],['丈八蛇矛'],1],['张飞',['桃','桃'],['丈八蛇矛'],0]]){
    const {ps,use,view}=fixture([[name,hand,gear],['华雄']])
    const o=view().opts.find(o=>o.label.startsWith('武圣')||o.id==='丈八蛇矛')
    const ids=gear.length?(expected?ps[0].hand.filter(i=>pack[i].red):ps[0].hand):o.ids
    use(o.id,[...ids],[1])
    assert.equal(ps[0].hand.length,hand.length-o.min+expected)
  }
})
test('对照 · 火攻自己可弃刚展示的同一张牌',()=>{
  const {ps,play,use}=fixture([['张飞',['火攻','杀']],['吕蒙']])
  play('火攻',0)
  const id=ps[0].hand[0]
  use('show',[id])
  use('burn',[id])
  assert.equal(ps[0].hp,ps[0].max-1)
})
test('对照 · 铁索连环可同时选自己和另一人',()=>{
  const {ps,play}=fixture([['张飞',['铁索连环']],['吕蒙']])
  play('铁索连环',0,1)
  assert.deepEqual(ps.map(u=>u.linked),[true,true])
})
test('对照 · 无懈本轮跳过保留手牌并跳过下一次询问',()=>{
  const {ps,play,use,view}=fixture([['张飞',['无中生有','无中生有']],['吕蒙',['无懈可击']]])
  play('无中生有')
  use('skipRound')
  play('无中生有')
  assert.equal(view().stage,'play')
  assert.deepEqual(ps[1].hand.map(card),['无懈可击'])
})
test('对照 · 顺手牵羊暗选的牌背可跨序列化恢复',()=>{
  const {ps,play,game,view}=fixture([['张飞',['顺手牵羊']],['吕蒙',['桃','闪']]])
  play('顺手牵羊',1)
  const expected=game.wait.job.slots[1]
  assert.equal(view().opts[1].shown,undefined)
  const copy=JSON.parse(JSON.stringify(game))
  classicMove(copy,0,{id:'back1'})
  assert.ok(copy.ps[0].hand.includes(expected))
  assert.equal(ps[1].hand.length,2)
})
const guose=()=>{
  const f=fixture([['大乔',['兵粮寸断','乐不思蜀']],['张飞',['无懈可击']]])
  const material=f.ps[0].hand[0]
  assert.equal(pack[material].suit,'♦')
  f.use('国色',[material],[1])
  return f
}
test('国色转化方块兵粮后不能再贴乐',()=>{
  assert.equal(guose().view().opts.some(o=>o.label==='乐不思蜀'&&o.targets.includes(1)),false)
})
test('国色转化方块兵粮后，延时锦囊的生效名应为乐不思蜀',()=>{
  const {view,use}=guose()
  use('end')
  assert.equal(view().window.name,'乐不思蜀')
})
test('传导到藤甲的火焰伤害应加一点',()=>{
  const {ps,play}=fixture([['张飞',['火杀']],['吕蒙',[],[],true],['黄盖',[],['藤甲'],true]])
  play('火杀',1)
  assert.deepEqual(ps.slice(1).map(u=>u.max-u.hp),[1,2])
})
test('陆逊用最后一张决斗，先处理连营再让对手响应',()=>{
  const {game,play,view}=fixture([['陆逊',['决斗']],['张飞',['杀']]])
  assert.equal(card(game.deck[0]),'杀')
  play('决斗',1)
  assert.match(view().prompt,/连营/)
})
test('对照 · 借刀杀人打出火杀，保留火属性',()=>{
  const {ps,play,use}=fixture([['吕蒙',['借刀杀人']],['赵云',['火杀'],['青龙偃月刀']],['黄盖',[],['藤甲']]])
  play('借刀杀人',1,2)
  use('answer',[ps[1].hand[0]])
  assert.equal(ps[2].max-ps[2].hp,2)
})
test('激将火杀应对藤甲造成两点伤害',()=>{
  const {use,ps}=fixture([['刘备'],['赵云',['火杀']],['吕蒙'],['黄盖',[],['藤甲']]])
  use('激将',[],[3])
  use('answer',[ps[1].hand[0]])
  assert.equal(ps[3].max-ps[3].hp,2)
})
test('流离弃掉唯一武器时不应转移到距离二',()=>{
  const {game,ps,use,play,view}=fixture([['张飞',['杀']],['大乔',[],['麒麟弓']],['黄盖'],['吕蒙']])
  play('杀',1)
  if(!view().opts.some(o=>o.id==='redirect'&&o.targets.includes(3)))return
  try{use('redirect',[ps[1].gear[0]],[3])}catch(e){assert.match(e.message,/目标|范围|距离/);return}
  assert.ok(distance(game,1,3)<=1||ps[3].hp===ps[3].max,'卸下武器后仍能攻击距离二的目标')
})
test('对照 · 不重启服务也可能发生四张变六张，回座测试须对齐操作序号',()=>{
  const d=newClassic(5,undefined,false,91)
  const before=[...d.ps[0].hand]
  for(let k=0;k<2;k++){
    const i=d.wait.i
    assert.ok(i>=2)
    classicMove(d,i,autoClassic(classicView(d,i)))
  }
  assert.equal(before.length,4)
  assert.deepEqual(d.ps[0].hand.slice(0,4),before)
  assert.equal(d.ps[0].hand.length,6)
})
test('流离有两种代价时必须按具体弃牌复核距离',()=>{
  const {ps,play,use,view}=fixture([['张飞',['杀']],['大乔',['闪'],['麒麟弓']],['黄盖'],['吕蒙']])
  play('杀',1)
  assert.equal(view().stage,'shot')
  assert.throws(()=>use('redirect',[ps[1].gear[0]],[3]),/攻击范围/)
  use('redirect',[ps[1].hand[0]],[3])
  assert.equal(ps[3].hp,ps[3].max-1)
})
test('八人国战每个势力两席且双将不重复，少人时额外席位随机',()=>{
  const extras=new Set()
  for(let seed=1;seed<=100;seed++){
    const d=newClassic(8,undefined,true,seed)
    assert.equal(new Set(d.ps.flatMap(p=>[p.hero,p.second])).size,16)
    assert.deepEqual(['魏','蜀','吴','群'].map(r=>d.ps.filter(p=>p.role===r).length),[2,2,2,2])
    const roles=newClassic(5,undefined,true,seed).ps.map(p=>p.role)
    extras.add(roles.find((r,i)=>roles.indexOf(r)!==i))
  }
  assert.equal(extras.size,4)
})
test('十二人换座后主公先选五名中的一名，其他人三选一并能回放',()=>{
  const r=room('123456',12,'房主')
  for(let i=1;i<12;i++)r.people.push(guest('席'+i))
  dealOffers(r)
  const act=(i,type,extra={})=>command(r,i,{id:type+i,key:r.key,type,...extra})
  assert.throws(()=>act(1,'swap',{seat:0,other:1}))
  assert.throws(()=>act(1,'difficulty',{difficulty:'hard'}))
  act(0,'swap',{seat:0,other:1})
  assert.equal(r.host,1)
  assert.equal(snapshot(r,1).draft,undefined)
  act(1,'difficulty',{difficulty:'hard'})
  for(let i=0;i<12;i++)if(i!==1)act(i,'ready')
  act(1,'start')
  const {lord,roles}=r.selection
  const chosen=[]
  for(const i of [lord,...r.people.map((_,i)=>i).filter(i=>i!==lord)]){
    const v=snapshot(r,i)
    assert.equal(v.draft.length,i===lord?5:3)
    assert(!v.people.some(p=>'offers' in p||'pick' in p))
    const hero=v.draft[0]
    assert(!chosen.includes(hero))
    chosen[i]=hero
    act(i,'choose',{hero})
  }
  assert.deepEqual(r.classic.ps.map(p=>p.hero),chosen)
  assert.deepEqual(r.classic.ps.map(p=>p.role),roles)
  assert.deepEqual(r.classic,replayClassic(r.classic))
  assert.deepEqual(snapshot(r,0,1).classic.log,r.classic.log.slice(1))
})
test('人机可衔接铁索火杀，使用制衡和仁德',()=>{
  const {view,game,ps}=fixture([['张飞',['铁索连环','火杀']],['吕蒙'],['黄盖']])
  const a=autoClassic(view())
  assert.equal(view().opts.find(o=>o.id===a.id).label,'铁索连环')
  assert.deepEqual(a.targets.sort(),[1,2])
  classicMove(game,0,a)
  assert.equal(view().opts.find(o=>o.id===autoClassic(view()).id).label,'火杀')
  assert.equal(ps[0].linked,false)
  const f=fixture([['孙权',['闪电','闪']],['吕蒙']])
  assert.equal(autoClassic(f.view()).id,'制衡')
  const g=fixture([['刘备',['闪','杀','决斗']],['吕蒙'],['黄盖']])
  g.ps[0].role='农民';g.ps[0].hp--
  assert.equal(autoClassic(g.view()).id,'仁德')
})
