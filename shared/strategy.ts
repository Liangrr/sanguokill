import {card,kind,pack,slash,slashTone} from './classic.ts'
import type {Action,ClassicView,Choice} from './classic.ts'
import {publicDamage} from './impact.ts'
import {officers} from './book.ts'

export type Difficulty='easy'|'normal'|'hard'|'expert'
const equipment=['防具','武器','进攻马','防御马']
const element=(name:string)=>['火杀','雷杀','火攻','朱雀羽扇'].includes(name)

// Decisions only use a seat's public table and its own legal choices.
export function autoClassic(v:ClassicView,timeout=false,level:Difficulty='normal'):Action{
  const {me,opts,ps,stage}=v,p=ps[me]
  const easy=level==='easy',expert=level==='expert',hard=level==='hard'||expert
  const find=(id:string)=>opts.find(o=>o.id===id)
  const alive=ps.map((_,i)=>i).filter(i=>!ps[i].dead)
  const has=(i:number,n:string)=>ps[i].gear.some(c=>card(c)===n)
  const hand=(n:string)=>v.hand.some(c=>card(c)===n)
  const skill=(name:string)=>[p.hero,p.second].some(h=>h!=null&&officers[h].skills.some(s=>s[0].startsWith(name)))
  const power=(i:number)=>ps[i].hp+ps[i].count*.4+ps[i].gear.length*.5
  // A short memory of visible plays supplements the long-term damage record.
  const signals=ps.map(t=>t.attitude*3)
  if(expert)for(const e of v.events){
    if(e.fxOnly||!ps[e.by])continue
    const sign=['杀','雷杀','火杀','决斗','火攻','过河拆桥','顺手牵羊','兵粮寸断','乐不思蜀'].includes(e.name)?-1:
      ['桃','青囊','仁德'].includes(e.name)?1:0
    for(const i of e.targets)if(i!==e.by&&ps[i]){
      if(ps[i].role==='主公')signals[e.by]+=2*sign
      else if(ps[i].attitude)signals[e.by]+=Math.sign(ps[i].attitude)*sign
    }
  }
  // Positive values indicate enemies. Unknown identities stay unknown.
  function enemy(i:number){
    const t=ps[i]
    if(i===me)return -12
    if(v.nation||ps.length<=3)return t.role===p.role?-9:8
    const boss=t.role==='主公'
    const support=expert?signals[i]:t.attitude
    if(p.role==='反贼')return boss?10:support<0?-5:support>0?6:1
    if(p.role==='内奸'){
      if(alive.length===2)return 10
      if(boss)return -6
      const rebels=alive.filter(j=>ps[j].attitude<0).length
      return 3+power(i)*.25+(t.attitude<0&&rebels>=alive.length/3?3:0)
    }
    if(boss)return -11
    if(alive.length===2)return 10
    if(alive.filter(j=>j!==me&&ps[j].role!=='主公').every(j=>ps[j].attitude>0))return 1
    return support<0?7:support>0?-4:2
  }
  const reserve=(id:number)=>expert&&v.hand.includes(id)&&['闪','无懈可击','桃',...(p.hp<=1?['酒']:[])].includes(card(id))&&v.hand.filter(c=>card(c)===card(id)).length===1
  const value=(id:number)=>{
    const n=card(id)
    if(reserve(id))return n==='桃'?15:11
    if(n==='桃')return 10
    if(hard&&skill('急救')&&pack[id].red)return 8
    if(n==='闪'||n==='无懈可击'||n==='无中生有')return 7
    if(n==='酒'||element(n))return 5
    if(p.gear.includes(id))return n==='白银狮子'&&p.hp<p.max?0:6
    if(equipment.includes(kind(id))&&p.gear.some(k=>kind(k)===kind(id)))return 0
    return slash(n)||equipment.includes(kind(id))?4:n==='闪电'?1:3
  }
  const weak=(i:number)=>ps[i].max-ps[i].hp
  const attack=(i:number)=>enemy(i)+(enemy(i)>0?(weak(i)+Number(ps[i].hp===1)*3-ps[i].count*.12):0)
  const inDanger=(i:number)=>ps[i].hp<=1
  const linkedRisk=alive.reduce((r,i)=>r+(ps[i].linked?Math.sign(enemy(i))*(inDanger(i)?2:1):0),0)
  const armor=(i:number)=>card(ps[i].gear.find(id=>kind(id)==='防具')??-1)
  const piercing=v.piercing||has(me,'青釭剑')
  const damageType=(n:string)=>n==='雷杀'?'thunder':element(n)?'fire':'normal'
  // The chain carries the damage actually taken by the first target. Only the
  // initial slash benefits from the attacker's weapon, wine or armor piercing.
  const firstHit=(i:number,n:string,pierce=piercing)=>{
    const attack=n!=='火攻'
    const base=attack?1+Number(v.drunk)+Number(v.naked)+Number(!ps[i].count&&has(me,'古锭刀')):1
    return publicDamage(base,damageType(n),attack&&pierce?'':armor(i),ps[i].marks)
  }
  const chainSafe=(i:number,n:string,amount=firstHit(i,n))=>!amount||!ps[i].linked||!alive.some(k=>
    k!==i&&ps[k].linked&&enemy(k)<0&&publicDamage(amount,damageType(n),armor(k),ps[k].marks)>0)
  const hitScore=(i:number,n:string,c?:number,pierce=piercing)=>{
    if(expert){
      const amount=firstHit(i,n,pierce)
      if(!amount||element(n)&&!chainSafe(i,n,amount))return -50
    }
    if(!pierce&&n!=='火攻'){
      if(has(i,'藤甲')&&!element(n))return -50
      if(has(i,'仁王盾')&&c!=null&&!pack[c].red)return -50
    }
    return attack(i)+(element(n)&&has(i,'藤甲')&&n!=='雷杀'?4:0)+(ps[i].linked&&element(n)?linkedRisk*2:0)
  }
  function play(o:Choice):[number,Action]{
    const name=o.label, base=name.split(' · ')[0], costs=[...o.ids].sort((a,b)=>value(a)-value(b))
    const ids=costs.slice(0,o.min), ranked=[...o.targets].sort((a,b)=>attack(b)-attack(a))
    let targets=ranked.slice(0,o.lo)
    const done=(weight:number):[number,Action]=>[expert&&ids.some(reserve)&&!['青囊','龙魂桃'].includes(o.id)&&!targets.some(i=>enemy(i)>0&&inDanger(i))?-1:weight,{id:o.id,ids,targets}]
    if(o.id==='end')return done(0)
    if(o.fixed!=null&&equipment.includes(kind(o.fixed))){
      const current=p.gear.find(i=>kind(i)===kind(o.fixed!))
      if(current!=null)return done((name==='诸葛连弩'&&v.hand.some(i=>slash(card(i))))||(card(current)==='白银狮子'&&weak(me))?12:-1)
      return done(12)
    }
    if(['强袭','伪溃'].includes(name)&&p.hp<=1)return done(-1)
    if(['良助','大雾','怀橘','好施'].includes(name)){
      const friends=ranked.filter(i=>enemy(i)<0).sort((a,b)=>ps[a].hp-ps[b].hp)
      if(!friends.length)return done(-1)
      targets=friends.slice(0,1)
      return done(12)
    }
    if(['业炎','三恇'].includes(name)){
      targets=ranked.filter(i=>enemy(i)>0&&(!expert||name!=='业炎'||hitScore(i,'火攻')>0)).slice(0,o.hi)
      if(expert&&name==='业炎'&&targets.length===1&&alive.length>2&&!inDanger(targets[0])&&!has(targets[0],'藤甲'))return done(-1)
      return done(targets.length?9:-1)
    }
    if(name==='神愤'||name==='绽火'){
      const victims=alive.filter(i=>i!==me&&(name==='神愤'||ps[i].linked))
      if(expert&&victims.some(i=>enemy(i)<0&&(inDanger(i)||name==='绽火'||ps[i].role==='主公')||name==='绽火'&&!chainSafe(i,'火攻')))return done(-1)
      return done(victims.reduce((s,i)=>s+Math.sign(enemy(i)),0)>0?9:-1)
    }
    if(name==='无前'){
      const useful=opts.some(x=>slash(x.label)&&x.targets.some(i=>enemy(i)>0&&
        (!expert||hitScore(i,x.label,x.fixed,true)>0&&(inDanger(i)||ps[i].count>0||!piercing&&armor(i)))))
      return done(useful?15:-1)
    }
    if(expert&&name==='放逐'){
      const target=ranked.find(i=>enemy(i)<0&&ps[i].flipped)??ranked.find(i=>enemy(i)>0&&!ps[i].flipped)
      if(target==null)return done(-1)
      targets=[target];return done(8)
    }
    if(expert&&name==='强袭'){
      const target=ranked.find(i=>enemy(i)>0&&publicDamage(1,'normal',armor(i),ps[i].marks)>0)
      if(target==null)return done(-1)
      targets=[target];return done(8)
    }
    if(expert&&name==='狂风'){
      const victim=ranked.find(i=>enemy(i)>0&&chainSafe(i,'火攻')&&opts.some(x=>['火攻','火杀','龙怒','业炎'].includes(x.label)&&x.targets.includes(i)))
      if(victim==null)return done(-1)
      targets=[victim];return done(16)
    }
    if(expert&&name==='龙怒'){targets=ranked.filter(i=>enemy(i)>0&&hitScore(i,'火杀')>0).slice(0,o.lo);return done(targets.length===o.lo?9:-1)}
    if(['威震','攻心','离魂','挑衅','放逐','魄袭','狂风','驱虎','摧克','伪溃','急袭','龙怒','义勇','奇制','强袭'].includes(name)){
      return done(enemy(targets[0])>0?8:-1)
    }
    if(name==='桃'||o.id==='龙魂桃')return done(18)
    if(name==='无中生有')return done(17)
    if(name==='五谷丰登')return done(4)
    if(name==='桃园结义'){
      const net=alive.reduce((s,i)=>s-(weak(i)>0?Math.sign(enemy(i))*(inDanger(i)?2:1):0),0)
      return done(net>0||inDanger(me)?8:-1)
    }
    if(name==='酒'){
      const canHit=opts.some(x=>slash(x.label)&&x.targets.some(i=>hitScore(i,x.label,x.fixed)>0))
      return done(canHit?11:-1)
    }
    if(name==='南蛮入侵'||name==='万箭齐发'){
      let net=0
      for(const i of alive)if(i!==me&&!has(i,'藤甲')){
        if(!easy&&enemy(i)<0&&inDanger(i))return done(-1)
        net+=Math.sign(enemy(i))*(inDanger(i)?2:1)
      }
      return done(net>=0?5:-1)
    }
    if(name==='闪电')return done(!easy&&p.hp>=3&&(skill('鬼才')||alive.length>=4)&&!p.linked?1:-1)
    if(name==='苦肉')return done(p.hp>=3&&v.hand.length<=p.hp+1?4:-1)
    if(name==='青囊'||name==='结姻'){
      const target=ranked.filter(i=>enemy(i)<0).sort((a,b)=>ps[a].hp-ps[b].hp)[0]
      if(target==null)return done(-1)
      targets=[target]
      return done(weak(target)?13:-1)
    }
    if(name==='制衡'){
      if(easy)return done(-1)
      const toss=costs.filter(c=>value(c)<=1||value(c)<=4&&!opts.some(x=>x.fixed===c))
      if(!toss.length&&v.hand.length>p.hp&&value(costs[0])<5)toss.push(costs[0])
      ids.splice(0,ids.length,...toss.slice(0,o.max))
      return done(ids.length?3:-1)
    }
    if(name==='仁德'){
      if(easy)return done(-1)
      const candidates=ranked.filter(i=>enemy(i)<0||(!ps[i].role&&ps[i].attitude===0&&weak(me)>0&&p.role==='主公'))
      const to=candidates.sort((a,b)=>enemy(a)-enemy(b)||ps[a].count-ps[b].count)[0]
      if(to==null)return done(-1)
      targets=[to]
      const cnt=weak(me)&&costs.length>=3?2:Math.min(2,Math.max(0,v.hand.length-p.hp))
      if(!cnt||value(costs[cnt-1])>=8)return done(-1)
      ids.splice(0,ids.length,...costs.slice(0,cnt))
      return done(weak(me)?9:2)
    }
    if(name==='铁索连环'||name==='连环'){
      if(easy)return done(-1)
      const safe=ranked.filter(i=>ps[i].linked&&enemy(i)<0)
      const link=ranked.filter(i=>!ps[i].linked&&enemy(i)>0)
      const combo=opts.some(x=>element(x.label)&&x.targets.some(i=>link.includes(i)))
      targets=[...safe,...link].slice(0,o.hi)
      return done(targets.length&&(safe.length||combo||link.length>=2)?(combo?14:6):-1)
    }
    if(name==='重铸')return done(2)
    if(o.links){
      let best=-Infinity
      for(const a of ranked)for(const b of o.links[a]??[]){
        if(enemy(b)<0)continue
        const s=attack(b)+enemy(a)*.4
        if(s>best){best=s;targets=[a,b]}
      }
      return done(best>0?6:-1)
    }
    if(name==='激将'&&easy)return done(-1)
    if(slash(name)||o.id==='龙魂火杀'||['武神','朱雀羽扇','武圣','龙胆','丈八蛇矛','激将','火攻'].includes(base)){
      const cost=o.id==='丈八蛇矛'&&slashTone(ids)!=='black'?undefined:o.fixed??ids[0]
      const score=(i:number)=>hitScore(i,o.id==='龙魂火杀'?'火杀':name,cost)
      targets=ranked.filter(i=>enemy(i)>0&&score(i)>0).sort((a,b)=>score(b)-score(a)).slice(0,o.hi)
      if(!targets.length||name==='火攻'&&v.hand.length<2)return done(-1)
      return done(6+Number(element(name))*2+Number(hard&&inDanger(targets[0]))-(name==='激将'?2:0))
    }
    if(['顺手牵羊','过河拆桥','奇袭'].includes(name)){
      const wanted=ranked.filter(i=>enemy(i)>0&&ps[i].count+ps[i].gear.length)
      if(!wanted.length&&!easy){
        const help=ranked.find(i=>enemy(i)<0&&ps[i].delay.length)
        if(help!=null){targets=[help];return done(7)}
      }
      if(!wanted.length)return done(-1)
      const guarded=wanted.find(i=>ps[i].gear.some(c=>kind(c)==='防具')&&v.hand.some(c=>slash(card(c))))
      targets=[guarded??wanted[0]]
      return done(guarded!=null?15:8)
    }
    if(o.lo&&targets.some(i=>enemy(i)<0))return done(-1)
    return done(5)
  }
  if(stage==='play'){
    if(timeout)return {id:'end'}
    return opts.map(play).sort((a,b)=>b[0]-a[0])[0][1]
  }
  let o=opts[0]
  const pass=find('pass')??o
  const target=v.focus
  if(timeout)o=pass
  else if(stage==='music')o=p.hp<=1||weak(me)&&!alive.some(i=>ps[i].hp===1&&enemy(i)>0)?find('up')!:alive.some(i=>ps[i].hp===1&&enemy(i)<0)?pass:find('down')!
  else if(stage==='returnHearts'&&!p.flipped&&alive.filter(i=>i!==me&&ps[i].count>0).length<2)o=pass
  else if(stage==='wangzun'&&enemy(target)<0)o=pass
  else if(stage==='yaowu')o=find('heal')??find('draw')!
  else if(stage==='result'){
    const j=v.window
    o=pass
    if(j?.judging!=null&&j.name!=='洛神'){
      const good=(c:number)=>j.name==='闪电'?!(pack[c].suit==='♠'&&pack[c].rank>=2&&pack[c].rank<=9):
        j.name==='乐不思蜀'?pack[c].suit==='♥':j.name==='兵粮寸断'?pack[c].suit==='♣':j.name==='刚烈'?pack[c].suit!=='♥':pack[c].red
      const want=enemy(j.by)<0
      if(good(j.judging)!==want){
        const id=find('change')?.ids.filter(c=>good(c)===want).sort((a,b)=>value(a)-value(b))[0]
        if(id!=null)return {id:'change',ids:[id]}
      }
    }
  }else if(find('save')&&enemy(target)>0)o=pass
  else if(find('counter')&&v.window){
    const j=v.window,good=['无中生有','五谷丰登','桃园结义'].includes(j.name)||j.name==='铁索连环'&&ps[j.target].linked
    const want=enemy(j.target)<0?good:!good
    const conserve=expert&&!j.negated&&['五谷丰登','铁索连环','桃园结义'].includes(j.name)&&!inDanger(j.target)&&!ps[j.target].linked&&v.hand.filter(c=>card(c)==='无懈可击').length<=1
    if(conserve||want!==j.negated||hard&&enemy(j.target)===2&&!inDanger(j.target)&&!j.negated)o=pass
  }else if(find('armor'))o=find('armor')!
  else if(stage==='help'&&p.role==='反贼')o=pass
  else if(stage==='take'){
    const options=opts.filter(x=>x.zone)
    const rating=(a:Choice)=>{
      if(enemy(target)<0)return a.zone==='delay'?10:-1
      if(a.zone==='hand')return 4
      if(a.zone==='delay')return -2
      if(a.label==='白银狮子'&&weak(target))return 0
      return a.shown!=null&&kind(a.shown)==='防具'?9:6
    }
    o=options.sort((a,b)=>rating(b)-rating(a))[0]??pass
    if(rating(o)<0&&find('pass'))o=pass
  }else if(stage==='retaliate'&&p.hp>=3)o=pass
  else if(stage==='guess')o=opts[(v.round+v.me+v.remaining)%opts.length]
  else if(stage==='hit'&&inDanger(target))o=pass
  else if(stage==='fierce'&&enemy(target)<0)o=pass
  else if(stage==='ignite'&&enemy(target)<0)o=pass
  else if(stage==='draw'&&find('裸衣')&&(!v.hand.some(c=>slash(card(c)))||p.hp<=2))o=find('英姿')??pass
  else if(stage==='draw'&&find('突袭')&&o.targets.every(i=>enemy(i)<0))o=pass
  else if(stage==='rescue'&&find('save'))o=find('save')!
  else if(stage==='bonus'&&v.prompt.includes('连营')&&v.phase==='弃牌'&&p.hp<1)o=pass
  const ids=[...o.ids].sort((a,b)=>value(a)-value(b))
  if(['pick','sort'].includes(o.id))ids.reverse()
  if(o.byCard){
    for(const c of ids){
      const to=o.byCard[c]?.filter(i=>enemy(i)>0).sort((a,b)=>attack(b)-attack(a))[0]
      if(to!=null)return {id:o.id,ids:[c],targets:[to]}
    }
    return {id:pass.id}
  }
  const targets=[...o.targets].sort((a,b)=>attack(b)-attack(a))
  if(o.id==='give')targets.sort((a,b)=>Number(enemy(a)>0)-Number(enemy(b)>0)||ps[a].count-ps[b].count)
  const count=o.id==='突袭'?Math.max(o.lo,Math.min(o.hi,targets.filter(i=>enemy(i)>0).length)):o.lo
  return {id:o.id,ids:ids.slice(0,o.id==='sort'?o.max:o.min),targets:targets.slice(0,count)}
}
