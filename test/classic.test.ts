import {test} from 'node:test'
import assert from 'node:assert/strict'
import {catalog,heroes,officers} from '../shared/book.ts'
import {newClassic,classicMove,classicView,autoClassic,pack,card,roles,distance} from '../shared/classic.ts'
import type {Classic} from '../shared/classic.ts'
import {room,command,expire,guest,convertToBot,snapshot} from '../shared/room.ts'

const c=(name:string,i=0)=>pack.map((_,i)=>i).filter(c=>card(c)===name)[i]
const move=(d:Classic,id:string,ids:number[]=[],targets:number[]=[])=>classicMove(d,d.wait!.i,{id,ids,targets})
const play=(d:Classic,name:string,...ts:number[])=>move(d,'card'+d.ps[0].hand.find(v=>card(v)===name),[],ts)
function given(hands:string[][],h=[9,4,14,16,17]){
  const d=newClassic(hands.length,11,false,1)
  const count:Record<string,number>={}
  d.ps.forEach((p,i)=>{
    p.hero=h[i];p.hp=p.max=4;p.role=roles(hands.length)[i]
    p.hand=hands[i].map(n=>{count[n]=(count[n]??0)+1;return c(n,count[n]-1)})
  })
  d.deck=pack.map((_,j)=>j).filter(c=>!d.ps.some(p=>p.hand.includes(c)))
  return d
}
function refresh(d:Classic){
  const j=d.wait!.job
  assert.equal(j.k,'play')
  d.tasks.unshift(j)
  move(d,'end')
  return d
}
test('42 种手牌、原 25 将 40 技能和新增 2 将 3 技能，5/8 人隐藏身份与单机起手',()=>{
  assert.equal(Object.keys(catalog).length,42)
  assert.equal(heroes.length,27)
  assert.equal(heroes.slice(0,25).flatMap(h=>h.skills).length,40)
  assert.equal(heroes.flatMap(h=>h.skills).length,43)
  assert.deepEqual(roles(5),['主公','忠臣','反贼','反贼','内奸'])
  assert.deepEqual(roles(8),['主公','忠臣','忠臣','反贼','反贼','反贼','反贼','内奸'])
  const d=newClassic(5,11,false,1),v=classicView(d,1)
  assert.deepEqual(d.ps[0].hand.map(card),['杀','闪','无中生有','无懈可击','借刀杀人','诸葛连弩'])
  assert.deepEqual(v.opts,[])
  assert.equal(v.ps.filter(p=>p.role).length,2)
  assert.ok(!v.ps.some(p=>'hand'in p)&&!('tasks'in v)&&!('deck'in v))
})
test('杀、闪、龙胆、无双与回合限制',()=>{
  const d=refresh(given([['杀','杀'],['杀','闪']],[23,11]))
  play(d,'杀',1);move(d,'answer',[c('杀',2)])
  assert.equal(d.wait!.i,1)
  move(d,'answer',[c('闪')])
  assert.equal(d.ps[1].hp,4)
  assert.throws(()=>play(d,'杀',1))
  const f=refresh(given([['杀','杀'],['闪']],[9,4]))
  play(f,'杀',1);move(f,'pass')
  play(f,'杀',1);move(f,'answer',[c('闪')])
  assert.equal(f.ps[1].hp,3)
})
test('无中生有、连续无懈与单体取消群体锦囊',()=>{
  const d=refresh(given([['无中生有','无懈可击'],['无懈可击']]))
  play(d,'无中生有')
  move(d,'pass');move(d,'counter',[c('无懈可击',1)]);move(d,'counter',[c('无懈可击')])
  assert.equal(d.ps[0].hand.length,2)
  const f=refresh(given([['万箭齐发'],['无懈可击'],[]]))
  play(f,'万箭齐发');move(f,'counter',[c('无懈可击')])
  assert.deepEqual(f.ps.map(p=>p.hp),[4,4,3])
})
test('借刀要求有武器且在距离内，拒绝交武器或出杀再闪',()=>{
  for(const comply of [false,true]){
    const d=given([['借刀杀人'],['杀'],['闪'],[]])
    d.ps[1].gear=[c('诸葛连弩')];refresh(d)
    assert.throws(()=>play(d,'借刀杀人',2,1))
    assert.throws(()=>play(d,'借刀杀人',1,3))
    play(d,'借刀杀人',1,2)
    assert.equal(d.wait!.i,1)
    if(comply){
      move(d,'answer',[c('杀')]);assert.equal(d.wait!.i,2)
      move(d,'answer',[c('闪')]);assert.equal(d.ps[2].hp,4)
      assert.equal(d.ps[1].gear.length,1)
    }else{move(d,'pass');assert.ok(d.ps[0].hand.includes(c('诸葛连弩')))}
  }
})
test('酒火杀、铁索传导、藤甲加伤和白银狮子减伤',()=>{
  const d=given([['铁索连环','酒','火杀'],[],[]])
  d.ps[1].gear=[c('藤甲')];d.ps[2].gear=[c('白银狮子')];refresh(d)
  play(d,'铁索连环',1,2);play(d,'酒');play(d,'火杀',1)
  assert.deepEqual(d.ps.map(p=>p.hp),[4,1,3])
  assert.ok(d.ps.every(p=>!p.linked))
})
test('濒死求桃、主公误杀忠臣、死亡重算距离和最终胜负',()=>{
  const d=given([['杀','杀','杀','无中生有'],[],['桃'],[],[]])
  d.ps[1].hp=1;d.ps[0].gear=[c('青釭剑')];refresh(d)
  assert.equal(distance(d,0,2),2)
  play(d,'杀',1)
  assert.equal(d.wait?.i,2)
  move(d,'save',[c('桃')])
  assert.equal(d.ps[1].hp,1)
  play(d,'杀',1)
  assert.ok(d.ps[1].dead)
  assert.equal(d.ps[0].hand.length+d.ps[0].gear.length,0)
  assert.equal(distance(d,0,2),1)
  const f=refresh(given([['杀'],[]]))
  f.ps[1].hp=1;play(f,'杀',1)
  assert.equal(f.winner,'先手')
})
test('判定逆序，鬼才改判，延时锦囊跳阶段',()=>{
  const d=given([[],[],[]],[9,4,1])
  d.ps[1].delay=[c('乐不思蜀'),c('兵粮寸断')]
  const heart=pack.findIndex(v=>v.suit==='♥')
  d.ps[2].hand=[heart]
  d.deck=[pack.findIndex(v=>v.suit==='♠'),pack.findIndex(v=>v.suit==='♣')]
  refresh(d);move(d,'end')
  assert.match(d.wait!.text,/兵粮寸断/)
  move(d,'pass')
  assert.match(d.wait!.text,/乐不思蜀/)
  move(d,'change',[heart])
  assert.equal(d.turn,1);assert.equal(d.ps[1].hand.length,0)
  assert.equal(d.phase,'出牌')
})
test('联机托管、越权、超时和重复回执',()=>{
  const r=room('123456',5,'房主','classic')
  for(let i=1;i<5;i++)r.people.push({...guest('座'+i),ready:true})
  command(r,0,{type:'start',key:r.key,id:'start'})
  assert.equal(r.phase,'draft')
  assert.ok(expire(r,r.deadline))
  assert.ok(expire(r,r.deadline))
  const d=r.classic!,i=d.wait!.i,s=snapshot(r,i)
  const req={type:'classic',key:r.key,id:'op',action:autoClassic(s.classic!)} as const
  assert.throws(()=>command(r,(i+1)%5,req))
  command(r,i,req);const after=r.key
  command(r,i,req);assert.equal(r.key,after)
  const date=r.deadline
  assert.ok(expire(r,date))
  convertToBot(r,r.classic!.wait!.i,date)
  assert.ok(expire(r,date+1000))
})
test('逐人模拟 2～12 人及 4～8 人国战，终局与身份揭示',()=>{
  for(const nation of [true,false]){
    for(let n=nation?4:2;n<=(nation?8:12);n++)for(let h=0;h<5;h++){
      const d=newClassic(n,heroes[(h*5+n)%heroes.length].id,nation)
      if(nation)assert.ok(d.ps.every(p=>officers[p.hero].team===officers[p.second!].team&&officers[p.hero].team===p.role))
      let steps=0
      while(!d.winner){
        assert.ok(++steps<6000)
        const i=d.wait!.i,v=classicView(d,i)
        assert.ok(!v.ps[i].dead)
        classicMove(d,i,autoClassic(v))
      }
      assert.ok(classicView(d,0).ps.every(p=>p.role))
    }
  }
})
test('牌桌只展示公开用牌和判定，身份、响应列表与仁德赠牌内容保持私密',()=>{
  const d=refresh(given([['无中生有','桃'],['无懈可击'],[],[],[]],[7,4,14,16,17]))
  const privateId=c('桃')
  move(d,'仁德',[privateId],[2])
  const other=classicView(d,3)
  assert.equal(other.events.at(-1)?.cid,undefined)
  assert.equal(other.ps[2].role,'')
  assert.deepEqual(other.opts,[])
  play(d,'无中生有')
  const waiting=classicView(d,3)
  assert.equal(waiting.window?.name,'无中生有')
  assert.equal(waiting.window?.target,0)
  assert.equal(waiting.events.at(-1)?.cid,c('无中生有'))
  assert.ok(waiting.window&&!('order' in waiting.window)&&!('job' in waiting.window))
  assert.equal(waiting.prompt,'')
  move(d,'counter',[c('无懈可击')])
  assert.equal(classicView(d,3).events.at(-1)?.cid,c('无懈可击'))
  assert.equal(waiting.events.length,2)
})
test('延时锦囊先显示无懈窗口，逆序结算依次展示两次实际判定',()=>{
  const d=given([['无懈可击'],[],[],[],[]])
  d.ps[1].delay=[c('乐不思蜀'),c('兵粮寸断')]
  const first=pack.findIndex(p=>p.suit==='♠'),second=pack.findIndex(p=>p.suit==='♥')
  d.deck=[first,second]
  refresh(d);move(d,'end')
  assert.equal(classicView(d,0).window!.name,'兵粮寸断')
  move(d,'pass')
  assert.equal(classicView(d,1).window!.name,'乐不思蜀')
  move(d,'pass')
  const shown=classicView(d,2).events.filter(e=>e.judge).map(e=>e.judge)
  assert.deepEqual(shown,[{result:first,outcome:'跳过摸牌阶段'},{result:second,outcome:'乐不思蜀失效'}])
  assert.equal(d.turn,1)
  assert.equal(d.phase,'出牌')
})

test('铁索可单选自己、重置或连同他人，火攻自己可弃展示牌并传导一次',()=>{
  const d=refresh(given([['铁索连环','铁索连环','铁索连环','火攻','杀','闪'],['桃'],[]]))
  play(d,'铁索连环',0)
  assert.equal(d.ps[0].linked,true)
  play(d,'铁索连环',0)
  assert.equal(d.ps[0].linked,false)
  assert.throws(()=>play(d,'铁索连环',0,0))
  play(d,'铁索连环',0,1)
  play(d,'火攻',0)
  assert.equal(d.wait?.job.k,'reveal')
  assert.throws(()=>move(d,'show',[c('火攻')]))
  move(d,'show',[c('杀')])
  assert.equal(d.wait?.job.k,'ignite')
  assert.equal(d.wait?.i,0)
  assert.throws(()=>move(d,'burn',[c('闪')]))
  move(d,'burn',[c('杀')])
  assert.deepEqual(d.ps.map(p=>[p.hp,p.linked]),[[3,false],[3,false],[4,false]])
  assert.deepEqual(d.ps[0].hand,[c('闪')])
})
test('单张火攻不能对自己，仍可指定有手牌的对手，展示后能放弃',()=>{
  const d=refresh(given([['火攻'],['杀'],[]]))
  assert.throws(()=>play(d,'火攻',0))
  assert.throws(()=>play(d,'火攻',2))
  play(d,'火攻',1)
  assert.equal(d.wait?.i,1)
  const f=refresh(given([['火攻','杀'],[]]))
  play(f,'火攻',0);move(f,'show',[c('杀')]);move(f,'pass')
  assert.equal(f.ps[0].hp,4)
  assert.deepEqual(f.ps[0].hand,[c('杀')])
})
test('顺手和拆桥按所选背面结算，名字、牌号和背面映射不对外发布',()=>{
  for(const name of ['顺手牵羊','过河拆桥']){
    const d=refresh(given([[name],['杀','桃','酒'],[]]))
    play(d,name,1)
    const v=classicView(d,0),other=classicView(d,2)
    assert.deepEqual(v.opts.map(o=>o.id),['back0','back1','back2'])
    assert(v.opts.every(o=>o.shown===undefined&&o.ids.length===0))
    assert.equal(other.taking,null)
    assert.deepEqual(other.opts,[])
    assert(!JSON.stringify(v).includes('"slots"'))
    assert(!v.opts.some(o=>/杀|桃|酒/.test(o.label)))
    assert.throws(()=>move(d,'back3'))
    assert.throws(()=>move(d,'hand'))
    assert.throws(()=>move(d,'id'+c('桃')))
    assert.throws(()=>classicMove(d,1,{id:'back1'}))
    const copy=JSON.parse(JSON.stringify(d))
    const chosen=d.wait!.job.slots![1]
    for(const current of [copy,d]){
      move(current,'back1')
      assert(!current.ps[1].hand.includes(chosen))
      assert.equal(current.ps[0].hand.includes(chosen),name==='顺手牵羊')
      assert.equal(current.bin.includes(chosen),name==='过河拆桥')
      assert.equal(current.ps[1].hand.length,2)
      assert(!current.log.at(-1)?.includes(card(chosen)))
    }
    assert.deepEqual(copy.ps,JSON.parse(JSON.stringify(d.ps)))
  }
})
test('明选指定装备或判定牌，奇袭沿用拆桥，不允许伪造目标的其他牌',()=>{
  for(const name of ['顺手牵羊','过河拆桥','奇袭']){
    const d=given([[name==='奇袭'?'杀':name],['桃'],[]],[15,14,16])
    const t=d.ps[1]
    t.gear=[c('青釭剑'),c('白银狮子')];t.delay=[c('乐不思蜀')]
    refresh(d)
    if(name==='奇袭')move(d,name,[c('杀')],[1])
    else play(d,name,1)
    const v=classicView(d,0)
    assert.deepEqual(v.opts.map(o=>o.zone),['hand','gear','gear','delay'])
    assert.equal(v.taking?.name,name==='奇袭'?'过河拆桥':name)
    assert.throws(()=>move(d,'id'+c('闪电')))
    const chosen=name==='顺手牵羊'?t.delay[0]:t.gear[1]
    move(d,'id'+chosen)
    assert.equal(d.ps[0].hand.includes(chosen),name==='顺手牵羊')
    assert.equal(d.bin.includes(chosen),name!=='顺手牵羊')
    assert.deepEqual(t.hand,[c('桃')])
    assert(t.gear.includes(c('青釭剑')))
  }
})
test('本轮跳过只影响本人，保留无懈牌，跨目标、反制、回合与恢复，次轮重新询问',()=>{
  const d=refresh(given([['铁索连环','无懈可击','无中生有'],['无懈可击','无中生有']],[9,11]))
  play(d,'铁索连环',0,1)
  move(d,'skipRound')
  assert.equal(classicView(d,0).counterSkipped,true)
  assert.equal(classicView(d,1).counterSkipped,false)
  assert.equal(d.wait?.i,1)
  move(d,'counter',[c('无懈可击',1)])
  assert.deepEqual(d.ps.map(p=>p.linked),[false,true])
  assert.equal(d.wait?.job.k,'play')
  const f:Classic=JSON.parse(JSON.stringify(d))
  play(f,'无中生有')
  assert.equal(f.wait?.job.k,'play')
  move(f,'end')
  assert.equal(f.turn,1)
  assert.equal(f.round,1)
  move(f,'card'+c('无中生有',1))
  assert.equal(f.wait?.job.k,'play')
  move(f,'end')
  if(classicView(f,1).stage==='discard')move(f,'discard',f.wait!.opts[0].ids.slice(0,f.wait!.opts[0].min))
  assert.equal(f.round,2)
  assert(!classicView(f,0).counterSkipped)
  assert(f.ps[0].hand.includes(c('无懈可击')))
  const chain=f.deck.find(i=>card(i)==='铁索连环')!
  f.deck.splice(f.deck.indexOf(chain),1);f.ps[0].hand.push(chain)
  refresh(f);play(f,'铁索连环',0,1)
  assert.equal(f.wait?.i,0)
  move(f,'pass')
  assert.equal(f.wait?.i,0)
  assert.equal(f.wait?.job.b,1)
  move(f,'counter',[c('无懈可击')])
  assert(!f.ps[0].hand.includes(c('无懈可击')))
})
test('五谷丰登跳过反制不跳过选牌，也不会拦截闪和桃',()=>{
  const d=refresh(given([['五谷丰登','无懈可击'],[],[]]))
  play(d,'五谷丰登')
  move(d,'skipRound')
  assert.equal(d.wait?.job.k,'harvest')
  for(const i of [0,1,2]){
    assert.equal(d.wait?.i,i)
    move(d,'pick',[d.pool[0]])
  }
  assert.equal(d.wait?.job.k,'play')
  assert(d.ps[0].hand.includes(c('无懈可击')))
  const f=refresh(given([['万箭齐发'],['无懈可击','闪','桃']],[9,11]))
  f.ps[1].hp=1
  play(f,'万箭齐发')
  move(f,'skipRound')
  assert(f.wait?.opts.some(o=>o.ids.includes(c('闪'))))
  move(f,'pass')
  assert.equal(f.wait?.job.k,'rescue')
  move(f,'save',[c('桃')])
  assert.equal(f.ps[1].hp,1)
})
