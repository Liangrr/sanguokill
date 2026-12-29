import {autoClassic,classicMove,classicView,newClassic,prepareIdentities} from './classic.ts'
import type {Action,Classic,ClassicView,Difficulty} from './classic.ts'
import {offerSet,weighted,candidates,canComplete,readPool,standardPool} from './pool.ts'
import type {HeroPool} from './pool.ts'
import {check} from './validation.ts'
export type Variant='classic'|'nation'
export type Phase='classic'|'lobby'|'draft'|'end'
export type Seat={swaps?:number,offers?:number[],pick?:number,name:string,bot:boolean,ready:boolean,online:boolean}
export type Room={
  pausedMs?:number,paused?:{since:number,remaining:number},returnDeadline?:number,serverBans?:number[],locked?:boolean,variant:Variant,classic:Classic|null,practiceHero?:number,showcase?:boolean,code:string,size:number,host:number,phase:Phase,key:number,deadline:number,people:Seat[],
  roster?:HeroPool,difficulty?:Difficulty,allowHeroPick?:boolean,receipts:string[],selection?:ReturnType<typeof prepareIdentities>
}
export type Snap=Pick<Room,'pausedMs'|'serverBans'|'locked'|'code'|'size'|'host'|'phase'|'key'|'deadline'|'people'> & {
  selection?:{role:string,lord:number,lordHero?:number,locked:number[]}
  roster?:HeroPool,allowHeroPick:boolean,redraws?:number,draft?:number[],pick?:number,difficulty?:Difficulty,logFrom?:number,variant:Variant,classic:ClassicView|null,me:number,now:number
}
export type Intent={roster?:HeroPool,seat?:number,other?:number,size?:number,hero?:number,allowHeroPick?:boolean,difficulty?:Difficulty,action?:Action,type:'transfer'|'redraw'|'roster'|'swap'|'resize'|'choose'|'heroPick'|'difficulty'|'classic'|'ready'|'start'|'again',key:number,id:string}
export const guest=(name:string,bot=false):Seat=>({name,bot,ready:bot,online:true})
export function room(code:string,size:number,name:string,variant:Variant='classic',practiceHero?:number):Room{
  check(Number.isInteger(size)&&size>=2&&size<=12,'请选择 2～12 人')
  check(variant==='classic'||variant==='nation'&&size>=4&&size<=8,'对局模式无效')
  return {variant,classic:null,practiceHero,code,size,host:0,phase:'lobby',key:1,deadline:0,people:[guest(name)],receipts:[]}
}
// 演练指定武将与五谷教学保留原有起手。普通身份演练与开启自选的好友房走主公优先。
function allowsPicking(r:Room){
  return r.variant==='classic'&&(r.code?r.allowHeroPick!==false:r.size>=4&&r.practiceHero==null&&!r.showcase)
}
const randomRoll=(n:number)=>crypto.getRandomValues(new Uint32Array(1))[0]%n
const randomOf=(r:Room,ids:number[])=>weighted(r.roster,ids,randomRoll)
function remaining(r:Room,p:Seat){
  const count=(r.roster?.redraws??0)-(p.swaps??0)
  if(r.roster?.free||count<=0||!p.offers?.length)return 0
  return eligible(r,p).some(h=>!p.offers!.includes(h))?count:0
}
function clearOffers(r:Room){
  for(const p of r.people){delete p.pick;delete p.offers;delete p.swaps}
}
function eligible(r:Room,skip?:Seat){
  return candidates(r.roster??standardPool(),r.size,r.people.flatMap(p=>p!==skip&&p.pick!=null?[p.pick]:[]))
}
// Offers belong to seats, only their owners can view them.
export function dealOffers(r:Room){
  if(r.phase!=='lobby')return
  // 同时清理旧版本等待房里已发放的候选，防止绕过开局顺序。
  if(!allowsPicking(r)||r.size>=4){clearOffers(r);return}
  for(const seat of r.people){
    if(seat.bot)continue
    const free=eligible(r,seat)
    seat.offers=offerSet(r.roster,free,3,seat.offers??[],[],new Map(),randomRoll,seat.pick)
  }
}
export function snapshot(r:Room,i:number,from?:number):Snap{
  const {code,size,host,phase,key,people,deadline}=r
  check(people[i]&&!people[i].bot,'席位已离开')
  const allowHeroPick=allowsPicking(r)
  const s=phase==='draft'?r.selection:undefined
  const lordHero=s?people[s.lord].pick:undefined
  const privateOffer=s?(s.lord===i||lordHero!=null):phase==='lobby'&&size<4&&allowHeroPick
  const draft=privateOffer?people[i].offers:undefined
  return {pausedMs:r.pausedMs,locked:r.locked,serverBans:r.serverBans,classic:r.classic?classicView(r.classic,i,from):null,variant:r.variant,code,size,host,phase,key,allowHeroPick,roster:r.roster?structuredClone(r.roster):undefined,
    ...(s?{selection:{lord:s.lord,role:s.roles[i],lordHero,locked:people.flatMap((p,j)=>p.pick!=null?[j]:[])}}:{}),
    people:people.map(({name,bot,ready,online})=>({name,bot,ready,online})),
    ...(draft?{draft:[...draft],redraws:remaining(r,people[i])}:{}),...(privateOffer&&people[i].pick!=null?{pick:people[i].pick}:{}),difficulty:r.difficulty??'normal',
    ...(from!=null?{logFrom:from}:{}),deadline,me:i,now:Date.now()}
}
function phase(r:Room,next:Phase){
  delete r.paused
  delete r.returnDeadline
  r.phase=next
  r.key++
  r.deadline=0
}
function resetDraft(r:Room){
  delete r.selection
  delete r.pausedMs
  clearOffers(r)
  r.people.forEach(p=>{p.ready=p.bot})
  phase(r,'lobby')
  dealOffers(r)
}
function scheduleClassic(r:Room,now:number){
  const d=r.classic!
  phase(r,d.winner?'end':'classic')
  if(!d.wait)return
  const seat=r.people[d.wait.i],human=!seat.bot
  r.deadline=human?(r.code?now+(['play','discard','reorder'].includes(d.wait.job.k)?40000:15000):0):now+(!r.code&&d.ps[0].dead?60:d.wait.job.k==='harvest'?1300:520)
  if(human&&!seat.online)accelerate(r,now)
}
// Reconnect restores the original due time, never a fresh turn.
export function accelerate(r:Room,now=Date.now(),grace=1200){
  if(r.phase!=='classic'||!r.classic?.wait||!r.code||r.returnDeadline!=null||r.deadline<=now+grace)return
  const seat=r.people[r.classic.wait.i]
  if(seat.bot||seat.online)return
  r.returnDeadline=r.deadline;r.deadline=now+grace
}
// Freeze the real decision clock, not the short timer used for a disconnected seat.
// No seat information changes while everyone is away, including across restarts.
export function syncPresence(r:Room,now=Date.now()){
  if(!r.code||r.phase!=='classic'&&r.phase!=='draft')return
  if(!r.people.some(p=>p.online&&!p.bot)){
    if(!r.paused&&r.deadline){
      r.paused={since:now,remaining:Math.max(0,(r.returnDeadline??r.deadline)-now)}
      r.deadline=0
      delete r.returnDeadline
    }
    return
  }
  if(r.paused){
    if(r.phase==='classic')r.pausedMs=(r.pausedMs??0)+Math.max(0,now-r.paused.since)
    r.deadline=now+r.paused.remaining
    delete r.paused
    accelerate(r,now,10000)
  }
}
export function presence(r:Room,i:number,online:boolean,now=Date.now(),grace=10000){
  r.people[i].online=online
  syncPresence(r,now)
  if(r.paused||r.classic?.wait?.i!==i)return
  if(!online)accelerate(r,now,grace)
  else if(r.returnDeadline!=null){r.deadline=r.returnDeadline;delete r.returnDeadline}
}
function beginMatch(r:Room,now:number){
  const picks=allowsPicking(r)&&r.people.some(p=>p.pick!=null)?r.people.map(p=>p.pick??null):undefined
  const practice=r.code?undefined:r.selection?r.people[0].pick:r.practiceHero??(r.roster?randomOf(r,eligible(r)):11)
  r.classic=newClassic(r.size,practice,r.variant==='nation',r.selection?.seed,r.showcase,picks,2,r.roster)
  delete r.selection
  clearOffers(r)
  // 单人演练先处理其他座位的开局响应，再展示玩家的首个选择。
  const d=r.classic
  if(!r.code&&d.wait?.job.k==='wangzun'&&r.people[d.wait.i].bot){
    const i=d.wait.i
    classicMove(d,i,autoClassic(classicView(d,i),false,r.difficulty))
  }
  scheduleClassic(r,now)
}
const pickTime=30_000
function startRound(r:Room,now:number){
  if(r.size<4||!allowsPicking(r))return beginMatch(r,now)
  clearOffers(r)
  const s=r.selection=prepareIdentities(r.size,!r.code)
  const lord=r.people[s.lord]
  lord.offers=offerSet(r.roster,eligible(r),5,[],[],new Map(),randomRoll)
  phase(r,'draft')
  r.deadline=r.code?now+(lord.bot?1200:pickTime):0
}
// 优先发尚未出现的武将。10～12 人时允许候选重叠，锁定后只替换被占用的牌位。
function dealOthers(r:Room){
  const free=eligible(r)
  const pending=r.people.filter(p=>p.pick==null)
  const frequency=new Map(free.map(h=>[h,0]))
  for(const seat of pending){
    seat.offers=seat.offers?.filter(h=>frequency.has(h))??[]
    for(const h of seat.offers)if(frequency.has(h))frequency.set(h,frequency.get(h)!+1)
  }
  for(const seat of pending)seat.offers=offerSet(r.roster,free,3,seat.offers!,[],frequency,randomRoll)
}
function redraw(r:Room,i:number){
  const seat=r.people[i]
  const lobby=r.phase==='lobby'&&r.size<4&&!seat.ready
  check((lobby||r.phase==='draft'&&seat.pick==null)&&allowsPicking(r)&&seat.offers?.length,'当前不能换将')
  check(remaining(r,seat)>0,'换将次数已用完')
  const before=seat.offers,free=eligible(r,seat)
  check(free.some(h=>!before.includes(h)),'没有其他可换武将')
  const fresh=offerSet(r.roster,free,r.selection?.lord===i?5:3,[],before,new Map(),randomRoll)
  check(fresh.some(h=>!before.includes(h)),'没有符合条件的新候选')
  delete seat.pick
  seat.offers=fresh
  seat.swaps=(seat.swaps??0)+1
  if(lobby)dealOffers(r)
}
function lockHero(r:Room,i:number,h:number,now:number){
  const lord=r.selection!.lord,p=r.people[i]
  check(i===lord||r.people[lord].pick!=null,'请等待主公选将')
  check(p.pick==null,'已经确认出战武将')
  check(p.offers?.includes(h)&&eligible(r).includes(h),'该武将已被选择或不在候选中，请重新选择')
  p.pick=h
  delete p.offers
  if(i===lord){
    r.key++
    r.deadline=r.code?now+pickTime:0
  }
  dealOthers(r)
}
function finishDraft(r:Room,now:number,timedOut=false){
  const {lord}=r.selection!
  if(r.people[lord].pick==null){
    if(!timedOut)return
    lockHero(r,lord,randomOf(r,r.people[lord].offers!),now)
    timedOut=false // 其他人仍享有完整的选将时间。
  }
  // 保留同一阶段的操作序号，让不同玩家可以同时确认。已锁定的选择不可更改。
  if(!timedOut&&r.people.some(p=>!p.bot&&p.pick==null))return
  for(const [i,p] of r.people.entries())if(p.pick==null)lockHero(r,i,randomOf(r,p.offers!),now)
  beginMatch(r,now)
}
export function expire(r:Room,now=Date.now()){
  if(r.paused||!r.deadline||now<r.deadline)return false
  if(r.phase==='draft'){finishDraft(r,now,true);return true}
  if(r.phase!=='classic')return false
  const d=r.classic!,i=d.wait!.i
  classicMove(d,i,autoClassic(classicView(d,i),!r.people[i].bot&&r.people[i].online,r.difficulty))
  scheduleClassic(r,now)
  return true
}
// Deduplication belongs to the player even when the lobby renumbers seats.
export function remapReceipts(r:Room,before:Seat[]){
  const positions=before.map(p=>r.people.indexOf(p))
  r.receipts=r.receipts.flatMap(stamp=>{
    const split=stamp.indexOf(':'),next=positions[Number(stamp.slice(0,split))]
    return next>=0?[next+stamp.slice(split)]:[]
  })
}
export function command(r:Room,i:number,a:Intent,now=Date.now()){
  check(a&&typeof a.id==='string'&&a.id.length>0&&a.id.length<90,'操作标识无效')
  check(r.people[i]&&!r.people[i].bot,'席位无效')
  let stamp=i+':'+a.id
  if(r.receipts.includes(stamp))return
  check(!r.paused,'对局暂停中')
  check(!r.deadline||now<r.deadline,'本阶段已结束')
  check(a.key===r.key,'对局已更新，请重新选择')
  const host=r.host===i
  if(a.type==='transfer'&&host&&r.phase==='lobby'){
    const j=a.seat
    check(j!=null&&Number.isInteger(j)&&j!==i&&r.people[j]?.online&&!r.people[j].bot,'请选择在线真人玩家')
    r.host=j
    r.people.forEach(p=>p.ready=p.bot)
    r.key++
  }else if(a.type==='redraw')redraw(r,i)
  else if(r.phase==='draft'&&a.type==='choose'){
    check(a.hero!=null,'请选择武将')
    lockHero(r,i,a.hero,now)
    finishDraft(r,now)
  }else if(r.phase==='lobby'&&a.type==='choose'&&r.code){
    check(allowsPicking(r),'本局武将随机分配，不能自选')
    check(r.size<4,'身份局开局后由主公先选')
    const seat=r.people[i]
    check(!seat.ready&&seat.offers&&a.hero!=null&&seat.offers.includes(a.hero)&&eligible(r,seat).includes(a.hero),'该武将不可选，请重新选择')
    seat.pick=a.hero
    dealOffers(r)
  }else if(r.phase==='lobby'&&host&&a.type==='roster'&&r.code&&r.variant==='classic'){
    let pool=readPool(a.roster,r.size)
    if(r.serverBans?.length)pool=readPool({...pool,bans:[...new Set([...pool.bans,...r.serverBans])]},r.size)
    check(a.allowHeroPick==null||typeof a.allowHeroPick==='boolean','选将设置无效')
    const allow=a.allowHeroPick??allowsPicking(r)
    if(allow!==allowsPicking(r)||JSON.stringify(pool)!==JSON.stringify(r.roster??standardPool())){
      r.allowHeroPick=allow
      r.roster=pool
      resetDraft(r)
    }
  }else if(r.phase==='lobby'&&host&&a.type==='heroPick'&&r.code&&r.variant==='classic'){
    check(typeof a.allowHeroPick==='boolean','选将设置无效')
    if(a.allowHeroPick!==allowsPicking(r)){
      r.allowHeroPick=a.allowHeroPick
      resetDraft(r)
    }
  }else if(r.phase==='lobby'&&host&&a.type==='difficulty'){
    check(a.difficulty&&['easy','normal','hard','expert'].includes(a.difficulty),'难度无效')
    if(a.difficulty!==(r.difficulty??'normal')){
      r.difficulty=a.difficulty
      r.people.forEach(p=>p.ready=p.bot)
      r.key++
    }
  }else if(r.phase==='lobby'&&host&&a.type==='resize'){
    check(a.size!=null&&Number.isInteger(a.size)&&a.size>=Math.max(r.variant==='nation'?4:2,r.people.length)&&a.size<=(r.variant==='nation'?8:12),'人数不适用')
    if(a.size!==r.size){
      if(r.roster)readPool(r.roster,a.size)
      if(r.roster&&a.size<4&&!canComplete(r.roster,a.size,r.people.flatMap(p=>p.pick==null?[]:[p.pick])))clearOffers(r)
      r.size=a.size
      r.people.forEach(p=>p.ready=false)
      dealOffers(r)
      r.key++
    }
  }else if(r.phase==='lobby'&&host&&a.type==='swap'){
    const j=a.seat,k=a.other
    check(j!=null&&k!=null&&j!==k&&Number.isInteger(j)&&Number.isInteger(k)&&r.people[j]&&r.people[k],'请选择两个不同席位')
    const before=[...r.people]
    ;[r.people[j],r.people[k]]=[r.people[k],r.people[j]]
    remapReceipts(r,before)
    r.host=r.people.indexOf(before[i])
    stamp=r.host+':'+a.id
    r.people.forEach(p=>p.ready=false)
    r.key++
  }else if(r.phase==='lobby'&&a.type==='ready'&&!host)r.people[i].ready=!r.people[i].ready
  else if(r.phase==='lobby'&&a.type==='start'&&host){
    check(r.people.every((p,j)=>p.online&&(j===i||p.ready)),'请等待所有真人玩家准备')
    if(r.roster)readPool(r.roster,r.size)
    while(r.people.length<r.size)r.people.push(guest('军师 '+(r.people.length+1),true))
    startRound(r,now)
  }else if(r.phase==='classic'&&a.type==='classic'&&a.action){
    classicMove(r.classic!,i,a.action)
    scheduleClassic(r,now)
  }else if(r.phase==='end'&&host&&a.type==='again'){
    if(!r.code){r.classic=null;startRound(r,now)}
    else{
      r.classic=null
      resetDraft(r)
    }
  }else throw new Error('当前不能执行此操作')
  r.receipts.push(stamp)
  if(r.receipts.length>256)r.receipts.shift()
}
export function convertToBot(r:Room,i:number,now=Date.now()){
  Object.assign(r.people[i],guest('军师 '+(i+1),true))
  if(r.phase==='draft'){
    if(r.selection!.lord===i&&r.people[i].pick==null)r.deadline=Math.min(r.deadline,now+520)
    else finishDraft(r,now)
  }
  if(r.phase==='classic'&&r.classic?.wait?.i===i)r.deadline=now+520
}

// Independent allowlist. Observers never receive the projection of a player.
export function publicBoard(r:Room){
  const d=r.classic
  return {code:r.code,phase:r.phase,paused:!!r.paused,size:r.size,round:d?.round,turn:d?.turn,step:d?.phase,
    winner:d?.winner,lines:d?.log.slice(-8)??[],seats:r.people.map((seat,i)=>{
      const p=d?.ps[i]
      return {name:seat.name,online:seat.online,bot:seat.bot,hero:p?.hero,second:p?.second,
        hp:p?.hp,max:p?.max,count:p?.hand.length,dead:p?.dead,linked:p?.linked,
        role:p&&(d?.winner||d?.nation||r.size<=3||p.dead||p.role==='主公')?p.role:''}
    })}
}
export type PublicBoard=ReturnType<typeof publicBoard>
