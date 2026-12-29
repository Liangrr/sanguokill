// A JSON-serializable rules engine. Only the pending player's legal choices
// are projected to that seat. Each effect finishes before the next queued job.
import {catalog,officers as heroes,heroIds,originalIds,deputyId} from './book.ts'
import {candidates,readPool,weighted} from './pool.ts'
import type {HeroPool} from './pool.ts'
import {publicDamage} from './impact.ts'
import {check} from './validation.ts'
export const suits=['♠','♥','♣','♦']
const names=Object.keys(catalog)
const copies=[28,6,5,20,12,5,5,6,5,4,3,2,2,3,3,8,3,6,4,2,2,2,1,1,1,1,1,1,1,1,1,1,2,1,2,1,1,1,1,1,1,1]
export const pack=names.flatMap((name,j)=>Array.from({length:copies[j]},(_,k)=>{
  const s=(k+j)%4
  return {name,suit:suits[s],red:s%2===1,rank:1+(j*3+k*5)%13}
}))
export const card=(id:number)=>pack[id]?.name??''
export const face=(id:number)=>pack[id]?pack[id].suit+(['A','2','3','4','5','6','7','8','9','10','J','Q','K'][pack[id].rank-1]):''
export const kind=(id:number)=>catalog[card(id)]?.type
export const slash=(n:string)=>['杀','火杀','雷杀'].includes(n)
export type SlashTone='red'|'black'|'mixed'
export function slashTone(ids:number[]):SlashTone{
  if(!ids.length||ids.some(c=>!pack[c]))return 'mixed'
  return ids.every(c=>pack[c].red)?'red':ids.every(c=>!pack[c].red)?'black':'mixed'
}
export const roleGoal:Record<string,string>={先手:'击败对手',后手:'击败对手',地主:'击败两名农民',农民:'与另一名农民合力击败地主',主公:'消灭所有反贼与内奸',忠臣:'保护主公，消灭反贼和内奸',反贼:'击败主公，防止内奸独活',内奸:'清除其他人，最后单挑主公'}
export function roles(n:number){
  if(n===2)return ['先手','后手']
  if(n===3)return ['地主','农民','农民']
  const rebels=Math.floor(n/2)
  return ['主公',...Array(n-rebels-1-(n>=5?1:0)).fill('忠臣'),...Array(rebels).fill('反贼'),...(n>=5?['内奸']:[])] as string[]
}
export function lineup(n:number){
  const r=roles(n)
  return (n===2?'单挑':n===3?'斗地主':n===5||n===8?'身份局':'扩展身份局')+' · '+[...new Set(r)].map(x=>x+r.filter(y=>y===x).length).join(' ')
}
// A saved cursor makes random draws and shuffles repeatable without exposing
// future draws (or the seed) to players. Bots submit ordinary recorded moves.
type RandomState={rng?:number}
const freshSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0]
function roll(state:RandomState,n:number){
  let t=state.rng=((state.rng??freshSeed())+0x6D2B79F5)>>>0
  t=Math.imul(t^t>>>15,t|1)
  t^=t+Math.imul(t^t>>>7,t|61)
  return Math.floor(((t^t>>>14)>>>0)/4294967296*n)
}
function mix<T>(state:RandomState,a:T[]){
  for(let j=a.length-1;j>0;j--){const k=roll(state,j+1);[a[j],a[k]]=[a[k],a[j]]}
  return a
}
export type Score={damage:number,kills:number,healing:number}
type Player={marks?:Record<string,number>,flipped?:boolean,delayAs?:Record<number,string>,score?:Score,second?:number,hero:number,role:string,hp:number,max:number,dead:boolean,linked:boolean,hand:number[],gear:number[],delay:number[],attitude:number}
export type Choice={id:string,label:string,ids:number[],min:number,max:number,targets:number[],lo:number,hi:number,byCard?:Record<number,number[]>,links?:Record<number,number[]>,fixed?:number,zone?:'hand'|'gear'|'delay',shown?:number}
export type Action={id:string,ids?:number[],targets?:number[]}
type J={k:string,a:number,b:number,n:string,c:number,x:number,order?:number[],slots?:number[],flag?:boolean,chain?:boolean,ignore?:boolean,sub?:J,yes?:J,no?:J,extra?:number,weapon?:string,avoid?:number[],skills?:string[],redSlash?:boolean,tone?:SlashTone}
type Wait={i:number,text:string,opts:Choice[],job:J}
// A short public history is enough to redraw the table after reconnecting.
// A physical card goes here only after a public play or reveal.
export type TableEvent={fxOnly?:boolean,seq:number,by:number,name:string,targets:number[],cid?:number,judge?:{result:number,outcome:string}}
export type Classic={
  triggered?:number[],frames?:number[][],rules?:1|2|3,extraSeat?:number,resumeAfter?:number,roster?:HeroPool,rosterVersion?:2,
  started?:number,events?:TableEvent[],
  picks?:(number|null)[],seed?:number,rng?:number,practiceHero?:number,showcase?:boolean,turnCount?:number,
  skipCounters?:Record<number,number>,
  actions?:Action[],harvest?:{cards:number[],taken:Record<number,number>},
  nation:boolean,ps:Player[],deck:number[],bin:number[],pool:number[],tasks:J[],wait:Wait|null,
  turn:number,round:number,phase:string,log:string[],winner:string,used:string[],gift:number,attacks:number,drunk:boolean,naked:boolean,
  skipDraw:boolean,skipPlay:boolean,last?:{by:number,name:string,targets:number[],seq:number}
}
const job=(k:string,a:number,b=a,n='',c=-1,x=1):J=>({k,a,b,n,c,x})
function action(id:string,label:string,ids:number[]=[],min=0,max=min,targets:number[]=[],lo=0,hi=lo):Choice{
  return {id,label,ids,min,max,targets,lo,hi}
}
const pass=()=>action('pass','放弃')
const skipRound=()=>action('skipRound','本轮跳过')
const gainCard=(name:string)=>name==='顺手牵羊'||name==='反馈'
function takeOptions(t:Player,n:string){
  const opts:Choice[]=[]
  if(n!=='麒麟弓'){
    // The server sends only opaque slot numbers, never the shuffled hand or its IDs.
    for(let i=0;i<t.hand.length;i++)opts.push({...action('back'+i,'手牌 '+(i+1)),zone:'hand'})
  }
  for(const v of t.gear)if(n!=='麒麟弓'||kind(v).endsWith('马')){
    opts.push({...action('id'+v,card(v)),zone:'gear',shown:v})
  }
  if(['顺手牵羊','过河拆桥','反馈'].includes(n))for(const v of t.delay){
    opts.push({...action('id'+v,delayed(t,v)),zone:'delay',shown:v})
  }
  if(opts.length&&['反馈','麒麟弓'].includes(n))opts.push(pass())
  return opts
}
const yes=(s:string)=>action('yes',s)
const skill=(p:Player,n:string)=>!!p&&!p.dead&&[...heroes[p.hero].skills,...(p.second!==undefined?heroes[p.second].skills:[])].some(x=>x[0].split('（')[0]===n&&(!x[0].includes('主公技')||p.role==='主公'))
const hero=(d:Classic,i:number)=>heroes[d.ps[i].hero].name
const has=(p:Player,n:string)=>p.gear.some(c=>card(c)===n)
const weapon=(p:Player)=>p.gear.find(c=>kind(c)==='武器')??-1
const armed=(p:Player)=>card(weapon(p))
const all=(p:Player)=>p.hand.concat(p.gear,p.delay)
const own=(p:Player)=>p.hand.concat(p.gear)
// Losing the last hand card or equipment interrupts the effect that spent it.
function front(d:Classic,...js:J[]){
  let at=0
  while(d.tasks[at]?.k==='bonus'&&['连营','枭姬'].includes(d.tasks[at].n))at++
  d.tasks.splice(at,0,...js)
}
const note=(d:Classic,s:string)=>{d.log.push(s)}
function publish(d:Classic,e:Omit<TableEvent,'seq'>){
  if(d.rules&&skill(d.ps[e.by],e.name)&&!d.triggered?.includes(e.by))(d.triggered??=[]).push(e.by)
  const list=d.events??=[]
  list.push({...e,seq:(list.at(-1)?.seq??0)+1})
  if(list.length>20)list.shift()
}
function effect(d:Classic,by:number,name:string,targets:number[]=[],cid?:number){
  publish(d,{by,name,targets,fxOnly:true,cid})
}
function announce(d:Classic,a:number,n:string,ts:number[]=[],cid?:number){
  publish(d,{by:a,name:n,targets:[...ts],cid})
  d.last={by:a,name:n,targets:ts,seq:(d.last?.seq??0)+1}
  note(d,hero(d,a)+' · '+n+(ts.length?' → '+ts.map(i=>hero(d,i)).join('、'):''))
}
function order(d:Classic,first=d.turn){
  return d.ps.map((_,i)=>(i+first)%d.ps.length).filter(i=>!d.ps[i].dead)
}
export function distance(d:Classic,a:number,b:number,exclude=-1){
  const ring=order(d,a),i=ring.indexOf(b),p=d.ps[a],t=d.ps[b]
  if(a===b)return 0
  if(!t||t.dead||p.dead)return Infinity
  return Math.max(1,Math.min(i,ring.length-i)-Number(skill(p,'马术')||skill(p,'追击'))+Number(skill(t,'飞影'))-Number(p.gear.some(c=>c!==exclude&&kind(c)==='进攻马'))+Number(t.gear.some(c=>kind(c)==='防御马')))
}
const range=(p:Player,c=-1)=>weapon(p)===c?1:catalog[armed(p)]?.range||1
const emptyCity=(p:Player)=>skill(p,'空城')&&!p.hand.length
function inReach(d:Classic,a:number,exclude=-1){
  return order(d,a).filter(i=>a!==i&&distance(d,a,i,exclude)<=range(d.ps[a],exclude))
}
function tongji(d:Classic,reach:number[]){
  return reach.find(i=>d.ps[i].hand.length>d.ps[i].hp&&skill(d.ps[i],'同疾'))
}
function attackable(d:Classic,a:number,exclude=-1){
  const reach=inReach(d,a,exclude),only=tongji(d,reach)
  return reach.filter(i=>(only==null||only===i)&&!emptyCity(d.ps[i]))
}
function handLimit(d:Classic,i:number){
  const p=d.ps[i]
  const bonus=2*Number(skill(p,'绝境'))+Number(skill(p,'星守'))+Number(p.linked&&d.ps.some(u=>skill(u,'结营')))
  const penalty=Number(p.hp<p.max&&d.ps.some((u,j)=>j!==i&&skill(u,'止啼')&&distance(d,j,i)<=1))
  return Math.max(0,p.hp+bonus-penalty-Number(d.turn===i&&d.used.includes('妄尊')))
}
function top(d:Classic,n:number){
  const ids:number[]=[]
  for(let k=0;k<n;k++){
    if(!d.deck.length)d.deck=mix(d,d.bin.splice(0))
    if(!d.deck.length){note(d,'牌堆与弃牌堆均已用尽，停止取牌');break}
    ids.push(d.deck.shift()!)
  }
  return ids
}
function draw(d:Classic,a:number,n:number){
  if(!d.ps[a].dead)d.ps[a].hand.push(...top(d,n))
}
function score(p:Player){return p.score??={damage:0,kills:0,healing:0}}
function heal(d:Classic,i:number,n=1,source=i){
  const p=d.ps[i]
  if(!p.dead&&p.hp<p.max){score(d.ps[source]).healing+=Math.min(n,p.max-p.hp);p.hp=Math.min(p.hp+n,p.max);note(d,hero(d,i)+' 回复至 '+p.hp+' 点体力')}
}
function remove(arr:number[],x:number){const i=arr.indexOf(x);if(i>=0)arr.splice(i,1);return i>=0}
function lose(d:Classic,a:number,c:number,dest=d.bin){
  const p=d.ps[a]
  if(remove(p.hand,c)){
    if(a!==d.turn&&skill(p,'屯田'))change(p,'田',1)
    if(!p.hand.length&&skill(p,'连营'))front(d,job('bonus',a,a,'连营'))
  }else if(remove(p.gear,c)){
    if(skill(p,'旋风')){
      const b=richest(d,a)
      if(b!=null){randomHand(d,b);effect(d,a,'旋风',[b])}
    }
    if(card(c)==='白银狮子')heal(d,a)
    if(skill(p,'枭姬'))front(d,job('bonus',a,a,'枭姬',-1,2))
  }else if(!remove(p.delay,c))return
  else if(p.delayAs)delete p.delayAs[c]
  dest.push(c)
}
function discard(d:Classic,a:number,ids:number[]){for(const id of ids)lose(d,a,id)}
function resetTurn(d:Classic){
  d.used=[];d.attacks=d.gift=0;d.drunk=d.naked=d.skipDraw=d.skipPlay=false
  const a=d.turn
  d.phase='准备';note(d,'第 '+d.round+' 轮 · '+hero(d,a))
  const p=d.ps[a]
  if(skill(p,'七星'))weatherEnds(d,a)
  if(p.flipped){
    p.flipped=false;note(d,hero(d,a)+' 翻回正面，跳过回合');d.tasks.push(job('next',a));return
  }
  if(heroes[p.hero].group)prepareExpansion(d,a)
  if(skill(p,'观星'))front(d,job('stars',a))
  if(skill(p,'洛神'))front(d,job('beauty',a))
  if(p.role==='主公')for(const i of order(d))if(skill(d.ps[i],'妄尊'))front(d,job('wangzun',i,a))
  d.tasks.push(...[...p.delay].reverse().map(c=>job('delay',a,a,delayed(p,c),c)),...['draw','play','discard','end','next'].map(k=>job(k,a)))
}
// 预选和正式开局使用同一随机序列。先确定身份，不提前生成手牌或执行准备阶段。
function seatOrder(state:RandomState,n:number,solo:boolean,version:1|2){
  const hs=mix(state,[...(version===1?originalIds:heroIds)]),rs=mix(state,roles(n))
  if(solo){
    const z=rs.indexOf(roles(n)[0]);[rs[0],rs[z]]=[rs[z],rs[0]]
  }
  return {hs,rs}
}
export function prepareIdentities(n:number,solo:boolean){
  const seed=freshSeed(),{rs}=seatOrder({rng:seed},n,solo,2)
  return {seed,roles:rs,lord:rs.indexOf('主公')}
}
export function newClassic(n:number,practiceHero?:number,nation=false,seed=freshSeed(),showcase=false,picks?:(number|null)[],rosterVersion:1|2=2,roster?:HeroPool,modern:boolean|1|2|3=true):Classic{
  check(Number.isInteger(n)&&n>=2&&n<=12,'人数应为 2～12')
  check(!nation||n>=4&&n<=8,'国战需要 4～8 人')
  // A different pool length consumes a different number of random draws. Replay old seeds with the original pool.
  const state={rng:seed},solo=practiceHero!==undefined,{hs,rs}=seatOrder(state,n,solo,rosterVersion)
  if(roster){
    check(!nation&&(!picks||picks.length<=n&&(!solo||picks[0]===practiceHero)),'当前模式不可指定武将')
    roster=readPool(roster,n)
    const fixed=picks??(solo?[practiceHero!]:[])
    const used=fixed.filter((v):v is number=>v!=null)
    candidates(roster,n,used)
    for(let i=0;i<n;i++){
      if(fixed[i]!=null){hs[i]=fixed[i]!;continue}
      const pool=candidates(roster,n,used)
      check(pool.length,'选将后武将池不足')
      hs[i]=weighted(roster,pool,n=>roll(state,n))
      used.push(hs[i])
    }
  }else{
    if(solo){
      const h=hs.includes(practiceHero!)?practiceHero!:11
      remove(hs,h);hs.unshift(h)
    }
    if(picks){
      check(!nation&&(!solo||picks[0]===practiceHero)&&picks.length<=n,'当前模式不可指定武将')
      const selected=picks.filter((v):v is number=>v!=null)
      check(new Set(selected).size===selected.length&&selected.every(h=>hs.includes(h)),'选将无效')
      for(const [seat,h] of picks.entries())if(h!=null){
        const from=hs.indexOf(h)
        ;[hs[seat],hs[from]]=[h,hs[seat]]
      }
    }
  }
  const pairs:number[][]=[]
  if(nation){
    const teams=mix(state,['魏','蜀','吴','群']).map(team=>hs.filter(i=>heroes[i].team===team))
    // Every faction receives one pair before any faction receives a second.
    // 袁绍 is appended only as the last 群 deputy. Never replace a chosen primary.
    for(const team of teams)if(heroes[team[0]].team==='群')team.splice(3,0,deputyId)
    for(let round=0;round<2;round++)for(const team of teams){
      if(pairs.length<n)pairs.push(team.splice(0,2))
    }
    const picked=solo?pairs.findIndex(pair=>pair[0]===hs[0]):-1
    if(picked>=0)pairs.unshift(...pairs.splice(picked,1))
    else mix(state,pairs)
  }
  const ps=rs.map((role,i)=>{
    const hero=nation?pairs[i][0]:hs[i],second=pairs[i]?.[1]
    if(nation)role=heroes[hero].team
    const max=nation?Math.floor((heroes[hero].hp+heroes[second].hp)/2):heroes[hero].hp+Number(role==='主公'||role==='地主')
    return {hero,second,role,max,hp:max,hand:[],gear:[],delay:[],dead:false,linked:false,attitude:0}
  })
  const d:Classic={started:Date.now(),events:[],nation,ps,deck:mix(state,pack.map((_,i)=>i)),seed,rng:state.rng,actions:[],picks:picks?.slice(),practiceHero,turnCount:1,showcase,bin:[],pool:[],tasks:[],wait:null,turn:nation?0:rs.indexOf(roles(n)[0]),round:1,phase:'',log:[],winner:'',used:[],gift:0,attacks:0,drunk:false,naked:false,skipDraw:false,skipPlay:false}
  if(modern)d.rules=modern===true?3:modern
  if(rosterVersion===2)d.rosterVersion=2
  if(roster)d.roster=roster
  if(solo){
    const opener=showcase?['五谷丰登','万箭齐发','铁索连环','火杀','无中生有','桃园结义']:['杀','闪','无中生有','无懈可击','借刀杀人','诸葛连弩']
    if(showcase)d.deck.sort((a,b)=>Number(card(a)==='无懈可击')-Number(card(b)==='无懈可击'))
    const sample=opener.map(n=>d.deck.splice(d.deck.findIndex(id=>card(id)===n),1)[0])
    d.deck.unshift(...sample.slice(0,4));d.deck.splice(n*4,0,...sample.slice(4))
  }
  ps.forEach((p,i)=>{
    draw(d,i,4)
    if(skill(p,'七星'))change(p,'星',7)
    if(skill(p,'狂暴'))change(p,'暴怒',2)
  })
  resetTurn(d);run(d);recordFrame(d)
  return d
}
export function classicView(d:Classic,i:number,logFrom=0){
  const w=d.wait,mine=w?.i===i,p=d.ps[i]
  const j=w?.job
  // Public card and target only. Never serialize the response order or legal options for other seats.
  const window=j?.k==='trick'||j?.k==='result'?{
    name:j.n,by:j.a,target:j.b,cid:j.c,negated:!!j.flag,kind:j.k,judging:j.k==='result'?j.extra:undefined
  }:null
  const harvest=d.harvest??(d.pool.length?{cards:d.pool,taken:{} as Record<number,number>}:undefined)
  const usedBy=d.ps.map((u,seat)=>d.used.flatMap(key=>{
    const [name,owner]=key.split('@')
    return seat===(owner===undefined?d.turn:Number(owner))&&skill(u,name)?[name]:[]
  }))
  return {usedSkills:usedBy[d.turn],usedBy,piercing:d.turn===i&&d.used.includes('无前'),counterSkipped:d.skipCounters?.[i]===d.round,
    handLimit:handLimit(d,i),forcedTarget:mine&&j?.k==='play'?tongji(d,inReach(d,i)):undefined,
    inspected:mine&&j?.k==='inspect'?[...d.ps[j.b].hand]:undefined,
    taking:mine&&j?.k==='take'?{name:j.n,gain:gainCard(j.n),remaining:j.x}:null,
    discarded:d.bin.length,rescue:j?.k==='rescue'?j.b:null,
    harvest:harvest?{cards:[...harvest.cards],taken:{...harvest.taken},choosing:j?.k==='harvest'}:null,
    started:d.started,events:[...(d.events??[])],window,nation:d.nation,me:i,turn:d.turn,round:d.round,phase:d.phase,actor:w?.i??-1,winner:d.winner,remaining:d.deck.length,
    attacks:d.attacks,drunk:d.drunk,naked:d.naked,log:d.log.slice(logFrom),last:d.last,hand:[...p.hand],pool:[...d.pool],
    prompt:mine?w.text:'',opts:mine?legalChoices(d,w):[],stage:mine?w.job.k:'',focus:mine?w.job.b:-1,
    ps:d.ps.map(({hand,role,...u},j)=>({...u,count:hand.length,role:d.nation||d.ps.length<=3||i===j||u.dead||d.winner||role==='主公'?role:'',dist:distance(d,i,j),range:range(d.ps[j])}))}
}
export type ClassicView=ReturnType<typeof classicView>
function ask(d:Classic,j:J,i:number,text:string,opts:Choice[]){
  check(opts.length&&d.ps[i]&&!d.ps[i].dead,'响应席位无效')
  d.wait={i,text,opts,job:j}
}
// A pre-upgrade save can already be waiting for one of these decisions.
function legalChoices(d:Classic,w:Wait):Choice[]{
  const {job:j,opts}=w
  if(j.k==='take'&&!opts.some(o=>o.zone))return takeOptions(d.ps[j.b],j.n)
  if(j.k==='trick'&&!opts.some(o=>o.id==='skipRound'))return [...opts,skipRound()]
  if(j.k==='play'&&d.ps[w.i].hand.length>1&&d.ps[w.i].hand.some(c=>card(c)==='火攻'&&!opts.some(o=>o.fixed===c&&o.targets.includes(w.i))))return playChoices(d,w.i)
  return opts
}
function valid(got:number[],set:number[],min:number,max:number){
  return Array.isArray(got)&&got.length>=min&&got.length<=max&&new Set(got).size===got.length&&got.every(x=>set.includes(x))
}
export function classicMove(d:Classic,i:number,m:Action){
  const w=d.wait
  check(w&&w.i===i&&!d.winner&&m,'请等待你的操作')
  const o=legalChoices(d,w).find(o=>o.id===m.id),ids=m.ids??[],ts=m.targets??[]
  if(!o&&w.job.k==='play'&&typeof m.id==='string'&&m.id.startsWith('card')&&d.attacks){
    const c=Number(m.id.slice(4))
    if(d.ps[i].hand.includes(c)&&slash(card(c))&&!skill(d.ps[i],'咆哮')&&!has(d.ps[i],'诸葛连弩'))throw Error('本回合杀的次数已用完')
  }
  check(o&&valid(ids,o.ids,o.min,o.max)&&valid(ts,o.targets,o.lo,o.hi),'请选择合法的牌和目标')
  if(o.byCard)check(o.byCard[ids[0]]?.includes(ts[0]),'弃牌后目标不在攻击范围内')
  if(o.links)check(o.links[ts[0]]?.includes(ts[1]),'不在持刀者攻击范围内')
  const move={id:o.id,ids:[...ids],targets:[...ts]}
  d.actions?.push(move)
  d.wait=null
  execute(d,w.job,move)
  run(d);recordFrame(d)
}
// Public board checkpoints. Keep the latest state for a line if responses are silent.
function recordFrame(d:Classic){
  if(!d.rules)return
  const frames=d.frames??=[]
  const next=[d.log.length,d.turn,d.round,...d.ps.map(p=>p.dead?-99:p.hp)]
  if(frames.at(-1)?.[0]===next[0])frames.pop()
  frames.push(next)
}
// Replay only on the host. Never project the action stream, which can contain
// private choices. A prefix reproduces an intermediate pending decision.
export function replayClassic(saved:Classic,steps=saved.actions?.length??0){
  check(saved.seed!=null&&saved.actions&&Number.isInteger(steps)&&steps>=0&&steps<=saved.actions.length,'缺少有效的回放记录')
  const d=newClassic(saved.ps.length,saved.practiceHero,saved.nation,saved.seed,saved.showcase,saved.picks,saved.rosterVersion??1,saved.roster,saved.rules??false)
  d.started=saved.started
  for(const action of saved.actions.slice(0,steps))classicMove(d,d.wait!.i,action)
  return d
}
function run(d:Classic){
  for(let n=0;!d.winner&&!d.wait&&d.tasks.length;n++){
    check(n<3000,'结算步骤异常')
    const j=d.tasks.shift()!
    execute(d,j)
  }
  if(d.winner){d.phase='终局';d.tasks=[];d.wait=null}
}
// 武将标记随牌局保存，公开计数；暗牌仍只通过当前操作者的选项投影。
function mark(p:Player,name:string){return p.marks?.[name]??0}
function change(p:Player,name:string,n:number){
  const marks=p.marks??={}
  marks[name]=(marks[name]??0)+n
  if(marks[name]===0)delete marks[name]
}
function randomHand(d:Classic,i:number,to=d.bin){
  const hand=d.ps[i].hand
  if(!hand.length)return
  const c=hand[roll(d,hand.length)]
  lose(d,i,c,to)
  return c
}
function richest(d:Classic,a:number){
  return order(d,a).filter(i=>i!==a&&d.ps[i].hand.length).sort((i,j)=>d.ps[j].hand.length-d.ps[i].hand.length)[0]
}
function once(d:Classic,a:number,name:string){
  const key=name+'@'+a
  if(d.used.includes(key))return false
  d.used.push(key)
  effect(d,a,name)
  return true
}
function weatherEnds(d:Classic,a:number){
  for(const p of d.ps)for(const name of ['狂风','大雾'])if(mark(p,name)===a+1)delete p.marks![name]
}
function prepareExpansion(d:Classic,a:number){
  const p=d.ps[a]
  if(skill(p,'结营'))p.linked=true
  const bonus=(s:string,n:number)=>{if(n&&skill(p,s)){draw(d,a,n);effect(d,a,s)}}
  bonus('绝境',Number(p.hp<p.max))
  bonus('英魂',p.max-p.hp)
  bonus('红颜',Number(p.hand.some(v=>pack[v].suit==='♠')))
  if(skill(p,'拜印')&&mark(p,'忍')>=4&&!mark(p,'拜印')){
    change(p,'拜印',1);p.max--;p.hp=Math.min(p.hp,p.max);announce(d,a,'拜印')
  }
  if(skill(p,'魂姿')&&p.hp===1&&!mark(p,'魂姿')){
    change(p,'魂姿',1);heal(d,a);announce(d,a,'魂姿')
  }
  if(skill(p,'志继')&&!p.hand.length&&!mark(p,'志继')){
    change(p,'志继',1);heal(d,a);draw(d,a,2);announce(d,a,'志继')
  }
  bonus('拜印',2*mark(p,'拜印'))
  bonus('魂姿',mark(p,'魂姿'))
}
function finishExpansion(d:Classic,a:number){
  const p=d.ps[a]
  if(skill(p,'励战')){
    const injured=order(d).filter(i=>d.ps[i].hp<d.ps[i].max)
    if(injured.length)announce(d,a,'励战',injured)
    for(const i of injured)draw(d,i,1)
  }
  if(skill(p,'绝地')&&p.hp<=2){draw(d,a,2);effect(d,a,'绝地')}
  if(skill(p,'镇骨')&&p.hand.length<3){draw(d,a,3-p.hand.length);effect(d,a,'镇骨')}
  if(skill(p,'星垒')&&!p.gear.some(v=>kind(v)==='防具')){draw(d,a,1);effect(d,a,'星垒')}
  if(skill(p,'劫营')){
    const b=richest(d,a)
    if(b!=null){randomHand(d,b,p.hand);announce(d,a,'劫营',[b])}
  }
}
// Versioned choices keep active games and the saved action stream reproducible.
const since2=(d:Classic)=>(d.rules??0)>=2
// Only a physical last hand card qualifies. Paying with equipment leaves the hand intact.
function maxTargets(d:Classic,p:Player,handCard:boolean,converted=false){
  if(converted&&!since2(d))return 1
  const halberd=has(p,'方天画戟')&&handCard&&p.hand.length===1?2:0
  const extra=skill(p,'誓仇')?Math.max(0,p.max-p.hp):0
  return 1+(since2(d)?halberd+extra:Math.max(halberd,extra))
}
function extensionOptions(d:Classic,a:number,add:(o:Choice)=>void,shoot:boolean){
  const p=d.ps[a],alive=order(d,a),others=alive.slice(1),withHand=others.filter(i=>d.ps[i].hand.length)
  const black=p.hand.filter(c=>!pack[c].red),other=p.hand.filter(c=>kind(c)!=='基本牌')
  const suit=(s:string)=>p.hand.filter(c=>pack[c].suit===s)
  function offer(n:string,targets:number[]=[],ids?:number[],cost=ids?1:0,lo=targets.length?1:0,hi=lo){
    if(skill(p,n)&&!d.used.includes(n)&&!mark(p,n))add(action(n,n,ids,cost,cost,targets,lo,hi))
  }
  const one=(n:string,targets:number[],ids?:number[],cost=ids?1:0)=>offer(n,targets,ids,cost,1)
  one('离魂',withHand.filter(i=>!heroes[d.ps[i].hero].female),p.hand)
  one('良助',alive.filter(i=>d.ps[i].hp<d.ps[i].max),own(p))
  const forced=d.rules===3?tongji(d,inReach(d,a)):undefined
  const virtualSlash=(i:number)=>!emptyCity(d.ps[i])&&(forced==null||i===forced)
  one('伪溃',withHand.filter(virtualSlash))
  offer('引兵',[],other)
  if(skill(p,'武神')){
    const only=tongji(d,inReach(d,a))
    offer('武神',others.filter(i=>!emptyCity(d.ps[i])&&(only==null||i===only)),suit('♥'),1,1,maxTargets(d,p,true,true))
  }
  one('攻心',withHand)
  offer('业炎',others,undefined,0,1,3)
  if(mark(p,'星')){
    one('狂风',others)
    one('大雾',alive)
  }
  if(mark(p,'暴怒')>=2)offer('无前')
  if(mark(p,'暴怒')>=6)offer('神愤')
  if(skill(p,'龙魂')){
    if(p.hp<p.max)add(action('龙魂桃','龙魂 · 桃',suit('♥'),1))
    if(shoot)add(action('龙魂火杀','龙魂 · 火杀',suit('♦'),1,1,attackable(d,a),1,maxTargets(d,p,true,true)))
  }
  one('龙怒',others.filter(virtualSlash),p.hand)
  if(mark(p,'军略'))one('摧克',others)
  if(mark(p,'军略')>=2&&others.some(i=>d.ps[i].linked))offer('绽火')
  one('魄袭',withHand,p.hand)
  offer('鬼道',[],black)
  offer('连环',alive,suit('♣'),1,1,2)
  one('驱虎',others.filter(i=>d.ps[i].hp>p.hp),p.hand)
  one('强袭',inReach(d,a))
  one('好施',others)
  offer('缔盟',others,p.hand,1,2)
  if(p.hp<p.max)one('放逐',others,p.hand)
  one('挑衅',withHand)
  if(mark(p,'田')>=2)one('急袭',withHand)
  one('奇制',others,own(p))
  offer('成略',[],p.hand)
  one('怀橘',alive.filter(i=>!mark(d.ps[i],'橘')))
  offer('落英',[],suit('♣'))
  one('义勇',others,black)
  offer('三恇',withHand,p.hand,1,1,2)
  offer('决堰',[],p.gear)
  offer('怀柔',[],other)
  one('威震',others,p.hand,2)
}
function playExtension(d:Classic,a:number,m:Required<Action>){
  const {id:n,ids,targets:ts}=m,p=d.ps[a],b=ts[0]??a,t=d.ps[b],others=order(d,a).slice(1)
  const spend=(resource:string,cost:number)=>change(p,resource,-cost)
  if(n==='龙魂桃'||n==='龙魂火杀'||n==='武神'||n==='连环'){
    discard(d,a,ids)
    if(n==='龙魂桃')heal(d,a)
    else if(n==='龙魂火杀')launch(d,a,ts,'火杀',ids[0])
    else if(n==='连环')tactic(d,a,'铁索连环',ids[0],ts)
    else launch(d,a,ts,'杀',ids[0],undefined,false)
    return
  }
  d.used.push(n)
  discard(d,a,ids)
  switch(n){
    case '离魂':randomHand(d,b,p.hand);randomHand(d,b,p.hand);break
    case '良助':
      heal(d,b,1,a);draw(d,a,1)
      if(!mark(p,'返乡')){change(p,'返乡',1);p.max++;heal(d,a);announce(d,a,'返乡')}
      break
    case '强袭':case '伪溃':
      p.hp--
      if(n==='伪溃')randomHand(d,b)
      front(d,job('rescue',a,a),n==='伪溃'?shot(d,a,b,'杀',-1):hurt(a,b,n))
      break
    case '引兵':case '鬼道':case '成略':draw(d,a,2);break
    case '攻心':front(d,job('inspect',a,b));break
    case '业炎':case '绽火':{
      change(p,n,1)
      if(n==='绽火')spend('军略',2)
      const targets=n==='绽火'?others.filter(i=>d.ps[i].linked):ts
      front(d,...targets.map(i=>hurt(a,i,'火攻')))
      break
    }
    case '狂风':case '大雾':spend('星',1);(t.marks??={})[n]=a+1;break
    case '无前':spend('暴怒',2);break
    case '神愤':spend('暴怒',6);front(d,...others.map(i=>hurt(a,i,n)));break
    case '龙怒':launch(d,a,ts,'火杀',-1,undefined,false);break
    case '摧克':case '威震':case '义勇':case '驱虎':
      if(n==='摧克')spend('军略',1)
      if(n==='威震')draw(d,a,1)
      front(d,hurt(a,b,n));break
    case '魄袭':randomHand(d,b);randomHand(d,b);break
    case '好施':draw(d,a,2);draw(d,b,2);break
    case '缔盟':{
      const u=d.ps[ts[1]],left=[...t.hand],right=[...u.hand]
      for(const c of left)lose(d,b,c,u.hand)
      for(const c of right)lose(d,ts[1],c,t.hand)
      break
    }
    case '放逐':t.flipped=!t.flipped;draw(d,b,1);break
    case '挑衅':if(slash(card(randomHand(d,b)??-1)))draw(d,a,1);break
    case '急袭':spend('田',2);randomHand(d,b,p.hand);break
    case '奇制':draw(d,a,1);draw(d,b,1);randomHand(d,b);break
    case '怀橘':change(t,'橘',1);break
    case '决堰':case '落英':draw(d,a,3);break
    case '三恇':for(const i of ts)randomHand(d,i);break
    case '怀柔':draw(d,a,1);heal(d,a);break
    default:throw Error('未知的扩展技能')
  }
}

const group=['南蛮入侵','万箭齐发','五谷丰登','桃园结义']
const asAttack=(p:Player,c:number)=>slash(card(c))||skill(p,'武神')&&pack[c].suit==='♥'&&p.hand.includes(c)||skill(p,'龙魂')&&pack[c].suit==='♦'&&p.hand.includes(c)||skill(p,'武圣')&&pack[c].red||skill(p,'龙胆')&&card(c)==='闪'
const asDodge=(p:Player,c:number)=>card(c)==='闪'||skill(p,'龙魂')&&pack[c].suit==='♣'||skill(p,'倾国')&&!pack[c].red||skill(p,'龙胆')&&slash(card(c))
function allies(d:Classic,a:number,need:string){
  const p=d.ps[a],f=need==='杀'?'蜀':'魏'
  return skill(p,need==='杀'?'激将':'护驾')?order(d,a).filter(i=>i!==a&&heroes[d.ps[i].hero].team===f):[]
}
function playChoices(d:Classic,a:number){
  const p=d.ps[a],others=order(d,a).filter(i=>i!==a),alliesAndSelf=[a,...others],opts:Choice[]=[]
  const shoot=d.attacks<1+Number(d.used.includes('诈降')||d.used.includes('成略'))||has(p,'诸葛连弩')||skill(p,'咆哮')
  const add=(opt:Choice)=>{if(opt.targets.length>=opt.lo&&opt.ids.length>=opt.min)opts.push(opt)}
  for(const c of p.hand){
    const n=card(c)
    if(['闪','无懈可击'].includes(n)||n==='桃'&&p.hp>=p.max||n==='酒'&&d.used.includes(n))continue
    let ts:number[]=[],lo=0,hi=0,links:Choice['links']
    if(slash(n)){
      if(!shoot)continue
      ts=attackable(d,a);lo=1;hi=maxTargets(d,p,true)
    }else if(n==='借刀杀人'){
      links={}
      for(const b of others)if(armed(d.ps[b])&&attackable(d,b).length)links[b]=attackable(d,b)
      if(!Object.keys(links).length)continue
      ts=alliesAndSelf;lo=hi=2
    }else if(n==='闪电'){
      if(p.delay.some(id=>card(id)===n))continue
    }else if(n==='铁索连环'){ts=alliesAndSelf;lo=1;hi=2}
    else if(n==='火攻'){
      // When targeting oneself, the fire attack is no longer available to reveal.
      ts=alliesAndSelf.filter(i=>d.ps[i].hand.length>(i===a?1:0))
      lo=hi=1
    }
    else if(['过河拆桥','顺手牵羊','决斗','乐不思蜀','兵粮寸断'].includes(n)){
      lo=hi=1
      ts=others.filter(i=>{
        const t=d.ps[i]
        if((n==='顺手牵羊'||n==='乐不思蜀')&&skill(t,'谦逊'))return false
        if((n==='顺手牵羊'||n==='兵粮寸断')&&!skill(p,'奇才')&&distance(d,a,i)>1)return false
        if(n==='过河拆桥'||n==='顺手牵羊')return all(t).length>0
        if(n==='决斗')return !emptyCity(t)
        return !t.delay.some(id=>delayed(t,id)===n)
      })
    }
    add({...action('card'+c,n,[],0,0,ts,lo,hi),fixed:c,links})
  }
  const active=(name:string,ids:number[],min:number,max:number,ts:number[]=[],lo=0,hi=lo)=>{
    if((skill(p,name)||has(p,name))&&!d.used.includes(name))add(action(name,name,ids,min,max,ts,lo,hi))
  }
  const chains=p.hand.filter(c=>card(c)==='铁索连环')
  if(chains.length)opts.push(action('重铸','重铸',chains,1))
  const wounded=alliesAndSelf.filter(i=>d.ps[i].hp<d.ps[i].max)
  active('制衡',own(p),1,own(p).length)
  active('仁德',p.hand,1,p.hand.length,others,1)
  active('奇袭',own(p).filter(c=>!pack[c].red),1,1,others.filter(i=>all(d.ps[i]).length),1)
  active('国色',own(p).filter(c=>pack[c].suit==='♦'),1,1,others.filter(i=>!skill(d.ps[i],'谦逊')&&!d.ps[i].delay.some(c=>delayed(d.ps[i],c)==='乐不思蜀')),1)
  active('苦肉',[],0,0)
  active('青囊',p.hand,1,1,wounded,1)
  active('结姻',p.hand,2,2,wounded.filter(i=>i!==a&&!heroes[d.ps[i].hero].female),1)
  active('离间',own(p),1,1,others.filter(i=>!heroes[d.ps[i].hero].female&&!emptyCity(d.ps[i])),2)
  if(p.hand.length)active('反间',[],0,0,others,1)
  if(shoot){
    const ts=attackable(d,a)
    active('龙胆',p.hand.filter(c=>card(c)==='闪'),1,1,ts,1,maxTargets(d,p,true,true))
    active('丈八蛇矛',p.hand,2,2,ts,1,maxTargets(d,p,false,true))
    active('朱雀羽扇',p.hand.filter(c=>card(c)==='杀'),1,1,ts,1,maxTargets(d,p,true,true))
    if(skill(p,'武圣')){
      const reds=own(p).filter(c=>pack[c].red&&attackable(d,a,c).length&&(!d.attacks||card(c)!=='诸葛连弩'))
      for(const c of reds)add(action('武圣'+c,'武圣 · '+card(c),[c],1,1,attackable(d,a,c),1,maxTargets(d,p,p.hand.includes(c),true)))
    }
    if(allies(d,a,'杀').length)active('激将',[],0,0,ts,1)
  }
  if(heroes[p.hero].group)extensionOptions(d,a,add,shoot)
  opts.push(action('end','结束出牌'))
  return opts
}
function hurt(a:number,b:number,n='',c=-1,x=1){return job('hurt',a,b,n,c,x)}
function req(a:number,b:number,n:string,yes:J,no:J,x=1):J{return {...job('req',a,b,n,-1,x),yes,no}}
function shot(d:Classic,a:number,b:number,n:string,c:number,x=1):J{
  const w=armed(d.ps[a])
  return {...job('shot',a,b,n,c,x),weapon:w,ignore:w==='青釭剑'||d.turn===a&&d.used.includes('无前')}
}
function launch(d:Classic,a:number,ts:number[],n:string,c:number,tone?:SlashTone,counts=true){
  if(d.attacks&&skill(d.ps[a],'咆哮'))effect(d,a,'咆哮',ts)
  if(skill(d.ps[a],'无双'))effect(d,a,'无双',ts)
  if(counts)d.attacks++
  if(d.attacks===2&&skill(d.ps[a],'替身')){draw(d,a,2);effect(d,a,'替身')}
  if(skill(d.ps[a],'激昂')&&(since2(d)&&tone?tone==='red':pack[c]?.red)){draw(d,a,1);effect(d,a,'激昂')}
  const power=1+Number(d.drunk)+Number(d.naked)
  d.drunk=false
  front(d,...ts.map(i=>({...shot(d,a,i,n,c,power),flag:d.attacks===1&&skill(d.ps[a],'往烈'),tone})))
}
function tactic(d:Classic,a:number,n:string,c:number,ts:number[]){
  const p=d.ps[a]
  const targets=group.includes(n)?order(d,a).filter(i=>i!==a||n==='五谷丰登'||n==='桃园结义'):n==='借刀杀人'?[ts[0]]:ts.length?ts:[a]
  if(n==='五谷丰登'){
    d.pool=top(d,targets.length)
    d.harvest={cards:[...d.pool],taken:{}}
  }
  const jobs:J[]=targets.map(b=>({...job('trick',a,b,n,c),extra:ts[1]}))
  if(n==='五谷丰登')jobs.push(job('harvestEnd',a))
  front(d,...jobs)
  if(skill(p,'集智')&&c!==-1)front(d,job('bonus',a,a,'集智'))
}
function reckless(d:Classic,a:number){
  const p=d.ps[a]
  effect(d,a,'无谋')
  if(mark(p,'暴怒'))change(p,'暴怒',-1)
  else{p.hp--;front(d,job('rescue',a,a))}
}
function play(d:Classic,a:number,m:Required<Action>){
  const {id,targets:ts,ids}=m,p=d.ps[a],b=ts[0]??a,t=d.ps[b]
  if(id==='end')return
  front(d,job('play',a))
  const ordinary=id.startsWith('card'),c=ordinary?Number(id.slice(4)):ids[0]??-1
  const n=ordinary?card(c):id.startsWith('武圣')?'武圣':id
  const ability=n.startsWith('龙魂')?'龙魂':n
  announce(d,a,ability,ts,ordinary||['重铸','龙胆','武圣','奇袭','国色','朱雀羽扇','龙魂','武神','连环'].includes(ability)?c:undefined)
  if(!ordinary&&heroes[p.hero].group>=2&&skill(p,ability)&&!['龙胆','武圣'].includes(ability)){
    playExtension(d,a,m);return
  }
  if(n==='龙胆'&&skill(p,'冲阵')){randomHand(d,b,p.hand);effect(d,a,'冲阵',[b])}
  if(n==='武圣'&&skill(p,'义绝')&&once(d,a,'义绝'))draw(d,a,1)
  if(n==='制衡'&&skill(p,'远谋')&&p.hand.length&&p.hand.every(v=>ids.includes(v))){
    effect(d,a,'远谋');d.used.push('远谋')
  }
  if(n==='重铸'){discard(d,a,ids);draw(d,a,1);return}
  if((n==='顺手牵羊'||n==='兵粮寸断')&&distance(d,a,b)>1)effect(d,a,'奇才',[b])
  if(['制衡','青囊','结姻','离间','反间','酒'].includes(n))d.used.push(n)
  if(n==='仁德'){
    for(const i of ids)lose(d,a,i,t.hand)
    if(d.gift<2&&d.gift+ids.length>=2)heal(d,a)
    d.gift+=ids.length;return
  }
  if(n==='国色'||kind(c)==='延时锦囊'&&ordinary){
    lose(d,a,c,t.delay)
    if(n==='国色')(t.delayAs??={})[c]='乐不思蜀'
    return
  }
  if(ordinary&&['武器','防具','进攻马','防御马'].includes(kind(c))){
    const old=p.gear.find(i=>kind(i)===kind(c))
    if(old!=null)lose(d,a,old)
    lose(d,a,c,p.gear);return
  }
  discard(d,a,ordinary?[c]:ids)
  if(slash(n)||['武圣','龙胆','朱雀羽扇','丈八蛇矛'].includes(n)){
    const spear=n==='丈八蛇矛'
    launch(d,a,ts,n==='朱雀羽扇'?'火杀':slash(n)?n:'杀',spear?-1:c,spear?slashTone(ids):undefined)
  }
  else if(n==='激将')front(d,{...job('help',a,b,'杀'),order:allies(d,a,'杀'),yes:job('command',a,b),no:job('unanswered',a)})
  else if(n==='酒')d.drunk=true
  else if(n==='桃')heal(d,a)
  else if(n==='制衡')draw(d,a,ids.length+Number(d.used.includes('远谋')))
  else if(n==='奇袭')tactic(d,a,'过河拆桥',c,ts)
  else if(n==='苦肉'){if(skill(p,'诈降')){draw(d,a,1);effect(d,a,'诈降');d.used.push('诈降')}p.hp--;front(d,job('rescue',a,a),job('drawTwo',a))}
  else if(n==='青囊')heal(d,b,1,a)
  else if(n==='结姻'){heal(d,a);heal(d,b,1,a)}
  else if(n==='反间')front(d,job('guess',a,b))
  else if(n==='离间')tactic(d,ts[1],'决斗',-1,[b])
  else{
    tactic(d,a,n,c,ts)
    if(skill(p,'筹略')&&once(d,a,'筹略'))draw(d,a,2)
    if(n==='决斗'&&skill(p,'激昂')){draw(d,a,1);effect(d,a,'激昂')}
    if(skill(p,'无谋'))reckless(d,a)
  }
}
export function delayed(p:Pick<Player,'delayAs'>,c:number){return p.delayAs?.[c]??(kind(c)==='延时锦囊'?card(c):'乐不思蜀')}
function nextLightning(d:Classic,b:number,c:number){
  const i=order(d,b).find(i=>i!==b&&!d.ps[i].delay.some(x=>card(x)==='闪电'))
  if(i!==undefined&&remove(d.bin,c)){d.ps[i].delay.push(c);note(d,'闪电移至 '+hero(d,i))}
}
function resolveTactic(d:Classic,j:J){
  const {a,b,n,c}=j,p=d.ps[a],t=d.ps[b]
  const negated=j.flag
  if(negated){note(d,'无懈可击抵消了对'+hero(d,b)+'的「'+n+'」');if(n==='闪电')nextLightning(d,b,c);return}
  if(catalog[n]?.type==='延时锦囊'){front(d,job('judge',b,b,n,c));return}
  if(n==='无中生有'){draw(d,a,2);effect(d,a,n);note(d,hero(d,a)+' · 无中生有，摸两张牌')}
  if(n==='桃园结义'&&t.hp<t.max){heal(d,b,1,a);effect(d,b,'桃园回复')}
  if(n==='铁索连环'){effect(d,a,n,[b]);t.linked=!t.linked;note(d,hero(d,b)+(t.linked?' 已横置':' 解除连环'))}
  if(n==='五谷丰登'&&d.pool.length)front(d,job('harvest',b))
  if(n==='过河拆桥'||n==='顺手牵羊')front(d,job('take',a,b,n))
  if(n==='决斗')front(d,job('challenge',a,b,n,c))
  if(n==='借刀杀人'&&armed(t)&&!p.dead){
    const v=j.extra!
    const give=job('surrender',b,a,'交出武器')
    front(d,!d.rosterVersion||attackable(d,b).includes(v)?req(b,a,'杀',shot(d,b,v,'杀',-1),give):give)
  }
  if(n==='火攻'&&t.hand.length)front(d,job('reveal',a,b,n,c))
  if(n==='南蛮入侵'||n==='万箭齐发'){
    if(has(t,'藤甲')){effect(d,b,'藤甲');note(d,hero(d,b)+' 的藤甲抵挡了'+n)}
    else front(d,req(b,a,n==='南蛮入侵'?'杀':'闪',job('nothing',b),hurt(a,b,n,c)))
  }
}
function possible(d:Classic,a:number,n:string){
  const p=d.ps[a]
  const ids=n==='闪'?p.hand.filter(c=>asDodge(p,c)):own(p).filter(c=>asAttack(p,c))
  const opts:Choice[]=[]
  if(ids.length)opts.push(action('answer','打出'+n,ids,1))
  if(n==='杀'&&has(p,'丈八蛇矛')&&p.hand.length>=2)opts.push(action('spear','丈八蛇矛',p.hand,2))
  return opts
}
function judge(d:Classic,j:J,c:number){
  const {a,b,n}=j,red=pack[c].red,s=pack[c].suit
  const lightning=s==='♠'&&pack[c].rank>=2&&pack[c].rank<=9
  const outcome:Record<string,string>={
    乐不思蜀:s==='♥'?'乐不思蜀失效':'跳过出牌阶段',
    兵粮寸断:s==='♣'?'兵粮寸断失效':'跳过摸牌阶段',
    闪电:lightning?'受到 3 点雷电伤害':'闪电移至下家',
    洛神:red?'洛神结束':'获得判定牌',铁骑:red?'无法出闪':'可以出闪',
    八卦阵:red?'视为打出闪':'八卦阵失效',刚烈:s==='♥'?'刚烈失效':'刚烈生效'
  }
  publish(d,{by:a,name:n,targets:[a],cid:j.c,judge:{result:c,outcome:outcome[n]??'完成判定'}})
  note(d,hero(d,a)+' · '+n+'判定 '+face(c)+' '+card(c))
  if(n==='洛神'&&!red){if(remove(d.bin,c))d.ps[a].hand.push(c);front(d,job('beauty',a))}
  if(n==='铁骑'&&!red&&skill(d.ps[a],'骁骑')){draw(d,a,1);effect(d,a,'骁骑')}
  if(n==='铁骑')front(d,red?j.yes!:j.no!)
  if(n==='八卦阵'){
    if(red&&d.rules===3)respondSkill(d,a,b,'闪',[])
    front(d,red?j.yes!:j.no!)
  }
  if(n==='刚烈'&&s!=='♥')front(d,job('retaliate',a,b))
  if(n==='兵粮寸断'&&s!=='♣'){d.skipDraw=true;note(d,hero(d,a)+' 跳过摸牌阶段')}
  if(n==='乐不思蜀'&&s!=='♥'){d.skipPlay=true;note(d,hero(d,a)+' 跳过出牌阶段')}
  if(n==='闪电'){
    if(lightning)front(d,hurt(-1,a,'闪电',j.c,3))
    else nextLightning(d,a,j.c)
  }
  if(skill(d.ps[a],'天妒')&&d.bin.includes(c))front(d,job('claim',a,a,'天妒',c))
}
function kill(d:Classic,b:number,a:number){
  const t=d.ps[b]
  if(a>=0&&a!==b)score(d.ps[a]).kills++
  // 阵亡技可产生新的濒死询问，结算后才判胜负。旧回放保留旧时序。
  if(d.rules)front(d,job('verdict',b))
  if(skill(t,'武魂')){
    const victim=d.ps.map((_,i)=>i).filter(i=>i!==b&&!d.ps[i].dead&&mark(d.ps[i],'梦魇')).sort((i,j)=>mark(d.ps[j],'梦魇')-mark(d.ps[i],'梦魇'))[0]
    if(victim!=null){announce(d,b,'武魂',[victim]);front(d,hurt(b,victim,'武魂',-1,2))}
  }
  if(skill(t,'七星'))weatherEnds(d,b)
  t.dead=true;t.linked=false
  const collector=d.ps.findIndex(u=>skill(u,'行殇'))
  if(collector>=0){for(const v of own(t))lose(d,b,v,d.ps[collector].hand);effect(d,collector,'行殇',[b])}
  if(a>=0&&a!==b){
    if(skill(d.ps[a],'连破')&&d.resumeAfter==null)d.extraSeat=a
    if(skill(d.ps[a],'霸业')){heal(d,a);draw(d,a,2);effect(d,a,'霸业')}
  }
  discard(d,b,all(t));note(d,hero(d,b)+' 阵亡，身份为'+t.role)
  if(!d.nation&&a>=0&&!d.ps[a].dead&&t.role==='反贼'){
    draw(d,a,3);note(d,hero(d,a)+' 击杀反贼，奖励摸三张牌')
  }
  if(a>=0&&d.ps[a].role==='主公'&&t.role==='忠臣'){
    discard(d,a,own(d.ps[a]));note(d,'主公误杀忠臣，弃掉全部手牌和装备')
  }
  if(!d.rules)verdict(d)
}
function verdict(d:Classic){
  const alive=order(d)
  if(d.rules&&alive.some(i=>d.ps[i].hp<=0))return
  if(!alive.length){d.winner='和局';note(d,'无人存活，和局');return}
  if(d.nation||d.ps.length<=3){
    if(new Set(alive.map(i=>d.ps[i].role)).size===1)d.winner=d.ps[alive[0]].role+(d.nation?'势力':'')
  }else if(d.ps.some(p=>p.role==='主公'&&p.dead))d.winner=alive.length===1&&d.ps[alive[0]].role==='内奸'?'内奸':'反贼'
  else if(!alive.some(i=>['反贼','内奸'].includes(d.ps[i].role)))d.winner='主公与忠臣'
  if(d.winner)note(d,d.winner+'获胜')
}
function damage(d:Classic,j:J){
  const {a,b,n,c}=j,t=d.ps[b],p=d.ps[a],fire=n==='火杀'||n==='火攻',element=fire||n==='雷杀'||n==='闪电'
  const armor=j.ignore?'':card(t.gear.find(v=>kind(v)==='防具')??-1)
  const type=fire?'fire':element?'thunder':'normal'
  if(mark(t,'大雾')&&type!=='thunder'){effect(d,b,'大雾');return}
  let amount=publicDamage(j.x,type,armor,t.marks)
  if(mark(t,'橘')){change(t,'橘',-1);effect(d,b,'怀橘')}
  if(amount>0&&skill(t,'天香')){
    const heart=t.hand.find(v=>pack[v].suit==='♥')
    if(heart!=null&&once(d,b,'天香')){lose(d,b,heart);amount--}
  }
  if(!amount){note(d,hero(d,b)+' 免除了伤害');return}
  if(p&&a!==b)score(p).damage+=amount
  t.hp-=amount
  if(p&&a!==b){
    if(t.role==='主公')p.attitude-=2
    else if(t.attitude<0)p.attitude++
  }
  note(d,hero(d,b)+' 受到 '+amount+' 点'+(fire?'火焰':element?'雷电':'')+'伤害')
  const effects:J[]=[]
  for(const u of [p,t]){
    if(skill(u,'狂暴'))change(u,'暴怒',amount)
    if(skill(u,'军略'))change(u,'军略',amount)
  }
  if(skill(t,'忍戒'))change(t,'忍',amount)
  if(skill(t,'雄略')){draw(d,b,1);effect(d,b,'雄略')}
  if(skill(t,'节命')){draw(d,b,2);effect(d,b,'节命')}
  if(p&&!p.dead&&a!==b){
    if(skill(t,'武魂'))change(p,'梦魇',amount)
    if(skill(p,'狂骨')&&distance(d,a,b)<=1){heal(d,a,amount);effect(d,a,'狂骨')}
    if(skill(p,'破军')&&slash(n)){randomHand(d,b);effect(d,a,'破军',[b])}
    if(skill(p,'利驭')&&slash(n)&&a===d.turn&&d.phase==='出牌'&&once(d,a,'利驭'))randomHand(d,b,p.hand)
    if(skill(p,'夺锐')&&once(d,a,'夺锐'))randomHand(d,b,p.hand)
    if(skill(p,'征荣')&&once(d,a,'征荣'))draw(d,a,2)
  }
  if(p&&!p.dead&&slash(n)&&(j.tone?j.tone==='red':j.redSlash??pack[c]?.red)&&skill(t,'耀武'))effects.push(job('yaowu',a,b))
  if(t.hp<=0)effects.push(job('rescue',a,b,n,c))
  if(skill(t,'归心'))effects.push(job('returnHearts',b))
  if(skill(t,'奸雄')&&d.bin.includes(c))effects.push(job('claim',b,b,'奸雄',c))
  if(p&&!p.dead&&a!==b){
    if(skill(t,'反馈'))effects.push(job('take',b,a,'反馈'))
    if(skill(t,'刚烈'))effects.push(job('fierce',b,a))
    if(j.weapon==='麒麟弓'&&slash(n))effects.push(job('take',a,b,'麒麟弓'))
  }
  if(skill(t,'遗计'))for(let k=0;k<amount;k++)effects.push(job('legacy',b))
  if(element&&t.linked){
    t.linked=false
    if(!j.chain)for(const i of order(d))if(i!==b&&d.ps[i].linked)effects.push({...hurt(a,i,n,c,amount),chain:true,redSlash:j.redSlash,tone:j.tone})
  }
  front(d,...effects)
}
function execute(d:Classic,j:J,m?:Required<Action>){
  const {a,b,k,n,c,x}=j,p=d.ps[a],t=d.ps[b],id=m?.id,ids=m?.ids??[],ts=m?.targets??[],ok=id==='yes'
  const request=(i:number,text:string,opts:Choice[])=>ask(d,j,i,text,opts)
  const opt=(i:number,text:string,label:string)=>request(i,text,[yes(label),pass()])
  if(k==='next'){
    const extra=d.extraSeat!=null&&!d.ps[d.extraSeat].dead
    if(extra){
      d.resumeAfter=a;d.turn=d.extraSeat!;announce(d,d.turn,'连破')
    }else{
      d.turn=order(d,((d.resumeAfter??a)+1)%d.ps.length)[0]
      delete d.resumeAfter
    }
    delete d.extraSeat
    d.turnCount=(d.turnCount??d.round)+1
    if(!extra&&d.turn===(d.nation?order(d,0)[0]:d.ps.findIndex(u=>u.role===roles(d.ps.length)[0])))d.round++
    if(d.turnCount>240){d.winner='和局';note(d,'达到 240 回合上限，和局');return}
    resetTurn(d);return
  }
  if(['nothing','harvestEnd'].includes(k)){if(k==='harvestEnd'){d.bin.push(...d.pool.splice(0));delete d.harvest};return}
  if(k==='verdict'){verdict(d);return}
  if(k==='hurt'){if(!t.dead)damage(d,j);return}
  if(k==='rescue'){
    if(t.dead||t.hp>0)return
    if(skill(t,'涅槃')&&!mark(t,'涅槃')){
      change(t,'涅槃',1);t.hp=Math.min(3,t.max);draw(d,b,3);t.linked=false;announce(d,b,'涅槃');return
    }
    const seats=j.order??order(d)
    for(const i of seats){
      const u=d.ps[i]
      const savers=own(u).filter(v=>card(v)==='桃'||(card(v)==='酒'&&b===i)||skill(u,'龙魂')&&u.hand.includes(v)&&pack[v].suit==='♥'||skill(u,'涯角')&&card(v)==='酒'||skill(u,'急救')&&d.turn!==i&&pack[v].red)
      if(!savers.length||u.dead)continue
      if(!m)return request(i,hero(d,b)+' 濒死，仍需 '+(1-t.hp)+' 点回复',[action('save',i===b?'自救':'救援',savers,1),pass()])
      const save=id==='save'
      if(save){
        const v=ids[0]
        lose(d,i,v);announce(d,i,card(v)==='酒'?(i===b?'酒':'涯角'):card(v)==='桃'?'桃':skill(u,'龙魂')?'龙魂':'急救',[b],v)
        const extra=skill(t,'救援')&&i!==b&&heroes[u.hero].team==='吴'
        if(extra)effect(d,b,'救援')
        heal(d,b,extra?2:1,i)
        if(t.role==='主公')u.attitude++
      }
      if(t.hp<=0)front(d,{...j,order:seats.slice(seats.indexOf(i)+(save?0:1))})
      return
    }
    kill(d,b,a);return
  }
  if(k==='trick'){
    if(t.dead||n==='桃园结义'&&t.hp>=t.max)return
    const seats=j.order??order(d)
    for(const i of seats){
      if(d.skipCounters?.[i]===d.round)continue
      const counters=d.ps[i].hand.filter(v=>card(v)==='无懈可击'||skill(d.ps[i],'龙魂')&&pack[v].suit==='♠')
      if(!counters.length||d.ps[i].dead)continue
      if(!m)return request(i,hero(d,a)+' 的「'+n+'」对 '+hero(d,b)+(j.flag?' 已被抵消，再出可恢复效果':' 将生效，是否抵消？'),[action('counter','无懈可击',counters,1),action('pass','本次跳过'),skipRound()])
      if(id==='skipRound')(d.skipCounters??={})[i]=d.round
      if(id==='counter'){
        if(card(ids[0])!=='无懈可击')effect(d,i,'龙魂')
        lose(d,i,ids[0]);announce(d,i,'无懈可击',[b],ids[0])
        front(d,{...j,order:order(d,(i+1)%d.ps.length),flag:!j.flag})
        if(skill(d.ps[i],'无谋'))reckless(d,i)
        if(skill(d.ps[i],'集智'))front(d,job('bonus',i,i,'集智'))
      }else front(d,{...j,order:seats.slice(seats.indexOf(i)+1)})
      return
    }
    resolveTactic(d,j);return
  }
  if(!p||p.dead){if(k==='give')d.bin.push(c);return}
  switch(k){
    case 'inspect':{
      if(t.dead||!t.hand.length)return
      const hearts=t.hand.filter(v=>pack[v].suit==='♥')
      if(!m)return request(a,'攻心 · '+hero(d,b)+(hearts.length?' 的手牌，可弃一张红桃':' 没有红桃手牌'),[...hearts.map(v=>action('heart'+v,face(v)+card(v))),action('pass','收起')])
      if(id!=='pass'){const v=Number(id!.slice(5));lose(d,b,v);announce(d,a,'攻心',[b],v)}
      return
    }
    case 'returnHearts':
      if(!m)return opt(a,'归心 · 获得每名对手一张随机手牌，然后翻面','发动归心')
      if(ok){for(const i of order(d,a).slice(1))randomHand(d,i,p.hand);p.flipped=!p.flipped;announce(d,a,'归心')}
      return
    case 'music':
      if(!m)return request(a,'琴音 · 所有角色回复或失去一点体力',[action('up','全体回复'),action('down','全体失去体力'),pass()])
      if(id!=='pass'){
        announce(d,a,'琴音')
        const seats=order(d,a)
        if(id==='up')for(const i of seats)heal(d,i,1,a)
        else{for(const i of seats)d.ps[i].hp--;front(d,...seats.map(i=>job('rescue',-1,i)),...(d.rules?[job('verdict',a)]:[]))}
      }
      return
    case 'wangzun':
      if(!m)return opt(a,'妄尊 · 摸一张牌，主公本回合手牌上限减一','发动妄尊')
      if(ok){
        announce(d,a,'妄尊',[b])
        // 演练第一回合为主公预留两张教学牌，额外摸牌从其后抽取。联机不调整牌堆。
        if(d.practiceHero!=null&&d.turnCount===1)d.deck.unshift(...d.deck.splice(2,1))
        draw(d,a,1)
        d.used.push('妄尊')
        note(d,'主公本回合手牌上限减一')
      }
      return
    case 'yaowu':
      if(!m){
        announce(d,b,'耀武',[a])
        if(p.hp<p.max)return request(a,'耀武 · 选择红色杀的奖励',[action('heal','回复一点体力'),action('draw','摸一张牌')])
      }
      if(id==='heal')heal(d,a)
      else{draw(d,a,1);note(d,hero(d,a)+' 因耀武摸一张牌')}
      return
    case 'beauty':
      if(!m)return opt(a,'洛神 · 黑色判定牌可收入手中并再次判定','发动洛神')
      if(ok)front(d,job('judge',a,a,'洛神'))
      return
    case 'stars':{
      if(!m)return opt(a,'观星 · 调整牌堆顶和底的牌','发动观星')
      if(ok)front(d,{...job('reorder',a),order:top(d,Math.min(5,order(d).length))})
      return
    }
    case 'reorder':{
      const cards=j.order!
      if(!m)return request(a,'按下次摸牌的顺序点选，未选的置于牌堆底',[action('sort','确定顺序',cards,0,cards.length)])
      d.deck.unshift(...ids);d.deck.push(...cards.filter(v=>!ids.includes(v)));announce(d,a,'观星')
      return
    }
    case 'delay':
      if(remove(p.delay,c)){
        const name=delayed(p,c)
        if(p.delayAs)delete p.delayAs[c]
        d.phase='判定';d.bin.push(c);front(d,job('trick',a,a,name,c))
      }
      return
    case 'judge':{
      const v=top(d,1)[0]
      if(v===undefined){if(j.no)front(d,j.no);return}
      front(d,{...j,k:'result',extra:v})
      return
    }
    case 'result':{
      let v=j.extra!
      const queue=j.order??order(d)
      const i=queue.find(i=>skill(d.ps[i],'鬼才')&&d.ps[i].hand.length)
      if(i!==undefined){
        if(!m)return request(i,hero(d,a)+' 的'+n+'判定为 '+face(v)+card(v)+'，可更换',[action('change','鬼才',d.ps[i].hand,1),pass()])
        if(id==='change'){
          if(skill(d.ps[i],'筹谋')){d.ps[i].hand.push(v);effect(d,i,'筹谋')}
          else d.bin.push(v)
          v=ids[0];lose(d,i,v,[]);announce(d,i,'鬼才',[a],v)
        }
        // Remaining seats may respond to the replacement card, never twice to one judgement.
        if(since2(d)){
          const rest=queue.slice(queue.indexOf(i)+1)
          if(rest.some(k=>skill(d.ps[k],'鬼才')&&d.ps[k].hand.length)){
            front(d,{...j,extra:v,order:rest})
            return
          }
        }
      }
      d.bin.push(v);judge(d,j,v);return
    }
    case 'draw':{
      if(d.skipDraw)return
      d.phase='摸牌'
      if(skill(p,'涉猎')){
        const seen=new Set<string>()
        announce(d,a,'涉猎')
        for(const v of top(d,5)){
          const suit=pack[v].suit
          if(seen.has(suit))d.bin.push(v)
          else{seen.add(suit);p.hand.push(v)}
          effect(d,a,'涉猎',[],v)
          note(d,face(v)+card(v)+(p.hand.includes(v)?' · 获得':' · 弃置'))
        }
        return
      }
      const opts:Choice[]=[],targets=order(d).filter(i=>i!==a&&d.ps[i].hand.length)
      if(skill(p,'突袭')&&targets.length)opts.push(action('突袭','突袭',[],0,0,targets,1,2))
      if(skill(p,'英姿'))opts.push(action('英姿','英姿'))
      if(skill(p,'裸衣'))opts.push(action('裸衣','裸衣'))
      if(opts.length&&!m)return request(a,'摸牌阶段 · '+[...heroes[p.hero].skills,...(p.second!==undefined?heroes[p.second].skills:[])].find(s=>s[0]===opts[0].id)?.[1],[...opts,action('pass','正常摸牌')])
      if(id&&id!=='pass')announce(d,a,id,ts)
      if(id==='突袭'){
        for(const i of ts){const h=d.ps[i].hand;lose(d,i,h[roll(d,h.length)],p.hand)}
      }else{d.naked=id==='裸衣';draw(d,a,d.naked?1:id==='英姿'?3:2)}
      return
    }
    case 'play':
      if(d.skipPlay)return
      d.phase='出牌'
      if(!m)return request(a,'选择一张手牌或武将技能',playChoices(d,a))
      play(d,a,m);return
    case 'discard':{
      d.phase='弃牌'
      const limit=handLimit(d,a),cnt=p.hand.length-limit
      if(cnt<=0)return
      const opts=[action('discard','弃置 '+cnt+' 张',p.hand,cnt)]
      if(skill(p,'克己')&&!d.attacks&&!d.used.includes('打出杀'))opts.unshift(action('skip','克己'))
      if(!m)return request(a,'手牌上限为 '+limit+'，请弃置 '+cnt+' 张',opts)
      if(id==='skip')announce(d,a,'克己')
      else{
        discard(d,a,ids)
        if(skill(p,'忍戒'))change(p,'忍',ids.length)
        if(ids.length>=2&&skill(p,'琴音'))front(d,job('music',a))
      }
      return
    }
    case 'end':
      d.phase='结束'
      if(heroes[p.hero].group)finishExpansion(d,a)
      if(skill(p,'聚众')&&p.hand.length<2)front(d,job('bonus',a,a,'聚众'))
      if(skill(p,'闭月'))front(d,job('bonus',a,a,'闭月'))
      return
    case 'drawTwo':draw(d,a,2);return
    case 'bonus':
      if(!m)return opt(a,n+' · 是否摸 '+x+' 张牌？','发动'+n)
      if(ok){draw(d,a,x);announce(d,a,n)}
      return
    case 'claim':
      if(!d.bin.includes(c))return
      if(!m)return opt(a,n+' · 获得 '+face(c)+card(c),'发动'+n)
      if(ok&&remove(d.bin,c)){p.hand.push(c);announce(d,a,n)}
      return
    case 'take':{
      if(t.dead)return
      if(!m){
        const options=takeOptions(t,n)
        if(!options.length)return
        // Shuffle exactly once per decision. Keep the mapping in the private job
        // so refreshing the page or restoring a room cannot reroll the card backs.
        if(options.some(o=>o.zone==='hand'))j.slots=mix(d,[...t.hand])
        return request(a,n+' · 选择'+hero(d,b)+'区域的一张牌',options)
      }
      if(id==='pass')return
      const hidden=m.id.startsWith('back')
      const v=hidden?(j.slots??t.hand)[Number(m.id.slice(4))]:Number(m.id.slice(2))
      const gain=gainCard(n)
      if(['反馈','麒麟弓','过河拆桥','顺手牵羊'].includes(n))effect(d,a,n,[b])
      lose(d,b,v,gain?p.hand:d.bin)
      note(d,hero(d,a)+' · '+n+'，'+(gain?'获得':'弃置')+hero(d,b)+'的'+(hidden?'一张手牌':card(v)))
      if(x>1)front(d,{...j,slots:undefined,x:x-1})
      return
    }
    case 'harvest':
      if(!m)return request(a,'五谷丰登 · 选取一张牌',[action('pick','收入手牌',d.pool,1)])
      if(remove(d.pool,ids[0])){
        p.hand.push(ids[0])
        if(d.harvest)d.harvest.taken[ids[0]]=a
        effect(d,a,'取牌',[],ids[0])
        note(d,hero(d,a)+' 从五谷丰登获得 '+face(ids[0])+card(ids[0]))
      }
      return
    case 'surrender':{
      const v=weapon(p)
      if(v>=0){lose(d,a,v,t.dead?d.bin:t.hand);announce(d,a,'交出'+card(v),[b])}
      return
    }
    case 'guess':{
      if(!p.hand.length||t.dead)return
      if(!m)return request(b,'反间 · 猜测'+hero(d,a)+'交出的手牌花色',suits.map(s=>action(s,s)))
      const v=p.hand[roll(d,p.hand.length)]
      lose(d,a,v,t.hand);note(d,hero(d,b)+' 猜'+id+'，获得 '+face(v)+card(v))
      if(id!==pack[v].suit)front(d,hurt(a,b,'反间'))
      return
    }
    case 'reveal':
      if(!t.hand.length||t.dead)return
      if(!m)return request(b,a===b?'火攻自己 · 请选择要展示的手牌':'火攻 · 展示一张手牌',[action('show','展示',t.hand,1)])
      publish(d,{by:b,name:'展示',targets:[],cid:ids[0]})
      note(d,hero(d,b)+' 展示 '+face(ids[0])+card(ids[0]))
      front(d,{...j,k:'ignite',extra:ids[0]});return
    case 'ignite':{
      const suit=pack[j.extra!].suit,match=p.hand.filter(v=>pack[v].suit===suit)
      if(!match.length)return
      if(!m)return request(a,'弃置一张 '+suit+' 手牌，对'+(a===b?'自己':hero(d,b))+'造成火焰伤害',[action('burn','火攻',match,1),pass()])
      if(id==='burn'){effect(d,a,n,[b]);discard(d,a,ids);front(d,hurt(a,b,n,c))}
      return
    }
    case 'challenge':
      if(!t.dead)front(d,req(b,a,'杀',{...j,a:b,b:a},hurt(a,b,'决斗',c,1+Number(d.naked&&a===d.turn)),skill(p,'无双')?2:1))
      return
    case 'unanswered':d.used.push('激将');return
    case 'command':launch(d,a,[b],j.n||(slash(card(c))?card(c):'杀'),c,j.tone??(j.redSlash?'red':undefined));return
    case 'fierce':
      if(t.dead)return
      if(!m)return opt(a,'刚烈 · 判定不为红桃时令伤害来源二选一','发动刚烈')
      if(ok)front(d,job('judge',a,b,'刚烈'))
      return
    case 'retaliate':
      if(t.dead)return
      if(!m&&t.hand.length>=2)return request(b,'刚烈 · 弃两张手牌或受到 1 点伤害',[action('drop','弃置两张',t.hand,2),action('pass','承受伤害')])
      if(id==='drop')discard(d,b,ids)
      else front(d,hurt(a,b,'刚烈'))
      return
    case 'legacy':
      if(!m)return opt(a,'遗计 · 查看两张牌，再分别分配','发动遗计')
      if(ok)front(d,...top(d,2).map(v=>job('give',a,a,'遗计',v)))
      return
    case 'give':
      if(!m)return request(a,'遗计 · 将 '+face(c)+card(c)+' 交给一名角色',[action('give','交给',[],0,0,order(d),1)])
      d.ps[ts[0]].hand.push(c);announce(d,a,'遗计',ts);return
    default:combat(d,j,m)
  }
}
function responseSlash(p:Player,c:number){
  return slash(card(c))?card(c):skill(p,'龙魂')&&pack[c]?.suit==='♦'?'火杀':'杀'
}
function respondSkill(d:Classic,a:number,b:number,n:string,ids:number[]){
  const p=d.ps[a]
  if(ids.length===1&&!(n==='杀'?slash(card(ids[0])):n===card(ids[0]))){
    const ability=skill(p,'龙魂')?'龙魂':skill(p,'武神')?'武神':skill(p,'龙胆')?'龙胆':n==='闪'?'倾国':'武圣'
    effect(d,a,ability)
    if(d.rules===3&&ability==='武圣'&&skill(p,'义绝')&&once(d,a,'义绝'))draw(d,a,1)
    if(ability==='龙胆'&&skill(p,'冲阵')&&b!==a&&d.ps[b]){randomHand(d,b,p.hand);effect(d,a,'冲阵',[b])}
  }
  if(skill(p,'涯角')&&d.turn!==a){draw(d,a,1);effect(d,a,'涯角')}
  if(n==='闪'&&skill(p,'雷击')&&b!==a&&d.ps[b]){effect(d,a,'雷击',[b]);front(d,hurt(a,b,'雷杀'))}
}
function combat(d:Classic,j:J,m?:Required<Action>){
  const {a,b,n,k,c,x,weapon:w}=j,p=d.ps[a],t=d.ps[b],id=m?.id,ids=m?.ids??[],ts=m?.targets??[]
  const request=(i:number,text:string,opts:Choice[])=>ask(d,j,i,text,opts)
  if(k==='req'){
    const opts=possible(d,a,n)
    const armor=n==='闪'&&has(p,'八卦阵')&&!j.ignore&&!j.skills?.includes('阵')
    const list=allies(d,a,n)
    if(armor)opts.push(action('armor','八卦阵'))
    if(list.length&&!j.skills?.includes('主'))opts.push(action('call',n==='杀'?'激将':'护驾'))
    const success=x>1?{...j,skills:[],x:x-1}:j.yes!
    const failure=j.no!
    if(!opts.length||id==='pass'){front(d,failure);return}
    const detail=failure.k==='surrender'?'借刀杀人 · 攻击'+hero(d,j.yes!.b)+'，否则交出武器':j.yes?.k==='challenge'?'决斗 · '+hero(d,b)+' 向你挑战':n==='闪'?hero(d,b)+(j.no?.n==='万箭齐发'?' 使用万箭齐发':' 发动攻击'):hero(d,b)+' 使用南蛮入侵'
    if(!m)return request(a,detail+'，需 '+x+' 张'+n,[...opts,action('pass',failure.k==='surrender'?'交出武器':'承受伤害')])
    if(id==='armor'||id==='call'){
      if(id==='call')effect(d,a,n==='杀'?'激将':'护驾')
      const retry={...j,skills:[...(j.skills??[]),id==='armor'?'阵':'主']}
      if(id==='armor')front(d,{...job('judge',a,b,'八卦阵'),yes:success,no:retry})
      else front(d,{...job('help',a,b,n),order:list,yes:success,no:retry})
    }else{
      respondSkill(d,a,b,n,ids)
      discard(d,a,ids);announce(d,a,'打出'+n,[],ids.length===1?ids[0]:undefined)
      if(n==='杀'&&d.turn===a&&d.phase==='出牌')d.used.push('打出杀')
      if(success.k==='shot'&&ids.length===1){success.c=ids[0];success.n=responseSlash(p,ids[0])}
      if(success.k==='shot'&&ids.length===2)success.tone=slashTone(ids)
      front(d,success)
    }
    return
  }
  if(k==='help'){
    for(const i of j.order!){
      const opts=possible(d,i,n)
      if(!opts.length||d.ps[i].dead)continue
      if(!m)return request(i,'主公'+hero(d,a)+' 请求你代出'+n,[...opts,pass()])
      if(id==='pass')front(d,{...j,order:j.order!.slice(j.order!.indexOf(i)+1)})
      else{
        respondSkill(d,i,a,n,ids)
        discard(d,i,ids);announce(d,i,'代出'+n,[a],ids.length===1?ids[0]:undefined)
        if(['command','shot'].includes(j.yes!.k)){
          const v=ids.length===1?ids[0]:-1
          j.yes!.c=v
          if(ids.length===2)j.yes!.tone=slashTone(ids)
          if(d.rules)j.yes!.n=responseSlash(d.ps[i],v)
          else if(j.yes!.k==='shot')j.yes!.n=slash(card(v))?card(v):'杀'
        }
        front(d,j.yes!)
      }
      return
    }
    front(d,j.no!);return
  }
  if(t.dead)return
  switch(k){
    case 'shot':{
      if(emptyCity(t))return
      if(!m&&!j.avoid&&tongji(d,inReach(d,a))===b)effect(d,b,'同疾',[a])
      if(skill(t,'流离')&&own(t).length){
        const byCard:Record<number,number[]>={}
        for(const v of own(t)){
          // 流离用大乔弃牌后的距离，转移的杀仍属于原出杀者。
          const forced=tongji(d,inReach(d,a))
          const legal=inReach(d,b,v).filter(i=>i!==a&&!emptyCity(d.ps[i])&&!j.avoid?.includes(i)&&(forced==null||forced===i))
          if(legal.length)byCard[v]=legal
        }
        const costs=own(t).filter(v=>byCard[v])
        const targets=[...new Set(Object.values(byCard).flat())]
        if(!m&&costs.length)return request(b,'流离 · 弃牌后须在攻击范围内',[{...action('redirect','流离',costs,1,1,targets,1),byCard},pass()])
        if(id==='redirect'){
          discard(d,b,ids);announce(d,b,'流离',ts);front(d,{...j,b:ts[0],avoid:[...(j.avoid??[]),b]});return
        }
      }
      if(!j.ignore&&(has(t,'藤甲')&&n==='杀'||has(t,'仁王盾')&&(j.tone?since2(d)&&j.tone==='black':pack[c]&&!pack[c].red))){
        effect(d,b,has(t,'藤甲')?'藤甲':'仁王盾');note(d,hero(d,b)+' 的防具抵挡了'+n);return
      }
      front(d,{...j,k:'ride'})
      if(w==='雌雄双股剑'&&heroes[p.hero].female!==heroes[t.hero].female)front(d,{...j,k:'sword'})
      return
    }
    case 'sword':
      if(!m&&t.hand.length)return request(b,'雌雄双股剑 · 弃牌或令对方摸一张',[action('drop','弃一张',t.hand,1),action('pass','让对方摸牌')])
      if(id==='drop')discard(d,b,ids)
      else draw(d,a,1)
      return
    case 'ride':{
      const hit={...j,k:'hit'},miss={...j,k:'dodged'}
      if(skill(p,'烈弓')&&t.hp>=p.hp){effect(d,a,'烈弓',[b]);front(d,hit);return}
      if(j.flag){effect(d,a,'往烈',[b]);front(d,hit);return}
      const defend={...req(b,a,'闪',miss,hit,skill(p,'无双')||a===d.turn&&d.used.includes('无前')?2:1),ignore:j.ignore}
      if(skill(p,'铁骑')){
        if(!m)return request(a,'铁骑 · 红色判定使此杀无法闪避',[yes('发动铁骑'),pass()])
        if(id==='yes'){front(d,{...job('judge',a,b,'铁骑'),yes:hit,no:defend});return}
      }
      front(d,defend);return
    }
    case 'dodged':{
      note(d,hero(d,b)+' 成功闪避')
      if(w==='贯石斧'&&own(p).length>=2){
        if(!m)return request(a,'贯石斧 · 弃两张牌强行命中',[action('axe','贯石斧',own(p),2),pass()])
        if(id==='axe'){effect(d,a,'贯石斧',[b]);discard(d,a,ids);front(d,{...j,k:'hit'})}
      }
      if(w==='青龙偃月刀'&&(!d.rosterVersion||attackable(d,a).includes(b))){
        const opts=possible(d,a,'杀')
        if(!m&&opts.length)return request(a,'青龙偃月刀 · 可再出杀追击',[...opts,pass()])
        if(ids.length){
          respondSkill(d,a,b,'杀',ids)
          discard(d,a,ids);announce(d,a,'追击',[b],ids[0])
          front(d,shot(d,a,b,responseSlash(p,ids[0]),ids[0],1+Number(d.naked&&d.turn===a)))
        }
      }
      return
    }
    case 'hit':
      if(w==='寒冰剑'&&own(t).length>=2){
        if(!m)return request(a,'寒冰剑 · 可改为弃置对方两张牌',[yes('寒冰剑'),action('pass','造成伤害')])
        if(id==='yes'){effect(d,a,'寒冰剑',[b]);front(d,job('take',a,b,'寒冰剑',-1,2));return}
      }
      front(d,{...j,k:'hurt',x:x+Number(w==='古锭刀'&&!t.hand.length)})
  }
}

export {autoClassic} from './strategy.ts'
export type {Difficulty} from './strategy.ts'
