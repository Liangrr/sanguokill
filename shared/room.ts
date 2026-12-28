import {autoClassic,classicMove,classicView,newClassic,prepareIdentities} from './classic.ts'
import type {Action,Classic,ClassicView,Difficulty} from './classic.ts'
import {heroIds} from './book.ts'
import {check} from './validation.ts'
export type Variant='classic'|'nation'
export type Phase='classic'|'lobby'|'draft'|'end'
export type Seat={offers?:number[],pick?:number,name:string,bot:boolean,ready:boolean,online:boolean}
export type Room={
  variant:Variant,classic:Classic|null,practiceHero?:number,showcase?:boolean,code:string,size:number,host:number,phase:Phase,key:number,deadline:number,people:Seat[],
  difficulty?:Difficulty,allowHeroPick?:boolean,receipts:string[],selection?:ReturnType<typeof prepareIdentities>
}
export type Snap=Pick<Room,'code'|'size'|'host'|'phase'|'key'|'deadline'|'people'> & {
  selection?:{role:string,lord:number,lordHero?:number,locked:number[]}
  allowHeroPick:boolean,draft?:number[],pick?:number,difficulty?:Difficulty,logFrom?:number,variant:Variant,classic:ClassicView|null,me:number,now:number
}
export type Intent={seat?:number,other?:number,size?:number,hero?:number,allowHeroPick?:boolean,difficulty?:Difficulty,action?:Action,type:'swap'|'resize'|'choose'|'heroPick'|'difficulty'|'classic'|'ready'|'start'|'again',key:number,id:string}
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
const randomOf=(ids:number[])=>ids[crypto.getRandomValues(new Uint32Array(1))[0]%ids.length]
function clearOffers(r:Room){
  for(const p of r.people){delete p.pick;delete p.offers}
}
// Offers belong to seats, only their owners can view them.
export function dealOffers(r:Room){
  if(r.phase!=='lobby')return
  // 同时清理旧版本等待房里已发放的候选，防止绕过开局顺序。
  if(!allowsPicking(r)||r.size>=4){clearOffers(r);return}
  for(const seat of r.people){
    if(seat.bot)continue
    const free=heroIds.filter(h=>!r.people.some(p=>p!==seat&&p.pick===h))
    const offers=seat.offers?.filter(h=>free.includes(h))??[]
    while(offers.length<3){
      const pool=free.filter(h=>!offers.includes(h))
      offers.push(randomOf(pool))
    }
    seat.offers=offers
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
  return {classic:r.classic?classicView(r.classic,i,from):null,variant:r.variant,code,size,host,phase,key,allowHeroPick,
    ...(s?{selection:{lord:s.lord,role:s.roles[i],lordHero,locked:people.flatMap((p,j)=>p.pick!=null?[j]:[])}}:{}),
    people:people.map(({name,bot,ready,online})=>({name,bot,ready,online})),
    ...(draft?{draft:[...draft]}:{}),...(privateOffer&&people[i].pick!=null?{pick:people[i].pick}:{}),difficulty:r.difficulty??'normal',
    ...(from!=null?{logFrom:from}:{}),deadline,me:i,now:Date.now()}
}
function phase(r:Room,next:Phase){
  r.phase=next
  r.key++
  r.deadline=0
}
function resetDraft(r:Room){
  delete r.selection
  clearOffers(r)
  r.people.forEach(p=>{p.ready=p.bot})
  phase(r,'lobby')
  dealOffers(r)
}
function scheduleClassic(r:Room,now:number){
  const d=r.classic!
  phase(r,d.winner?'end':'classic')
  if(!d.wait)return
  const human=!r.people[d.wait.i].bot
  r.deadline=human?(r.code?now+(['play','discard','reorder'].includes(d.wait.job.k)?40000:15000):0):now+(!r.code&&d.ps[0].dead?60:d.wait.job.k==='harvest'?1300:520)
}
function beginMatch(r:Room,now:number){
  const picks=allowsPicking(r)&&r.people.some(p=>p.pick!=null)?r.people.map(p=>p.pick??null):undefined
  const practice=r.code?undefined:r.selection?r.people[0].pick:r.practiceHero??11
  r.classic=newClassic(r.size,practice,r.variant==='nation',r.selection?.seed,r.showcase,picks)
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
  const lord=r.people[s.lord],five:number[]=[]
  while(five.length<5)five.push(randomOf(heroIds.filter(id=>!five.includes(id))))
  lord.offers=five
  phase(r,'draft')
  r.deadline=r.code?now+(lord.bot?1200:pickTime):0
}
// 优先发尚未出现的武将。10～12 人时允许候选重叠，锁定后只替换被占用的牌位。
function dealOthers(r:Room){
  const free=heroIds.filter(h=>!r.people.some(p=>p.pick===h))
  const pending=r.people.filter(p=>p.pick==null)
  const frequency=new Map(free.map(h=>[h,0]))
  for(const seat of pending){
    seat.offers??=[]
    for(const h of seat.offers)if(frequency.has(h))frequency.set(h,frequency.get(h)!+1)
  }
  for(const seat of pending)for(let j=0;j<3;j++){
    const options=seat.offers!
    if(frequency.has(options[j]))continue
    const pool=free.filter(h=>!options.includes(h))
    const min=Math.min(...pool.map(h=>frequency.get(h)!))
    const h=randomOf(pool.filter(h=>frequency.get(h)===min))
    options[j]=h
    frequency.set(h,min+1)
  }
}
function lockHero(r:Room,i:number,h:number,now:number){
  const lord=r.selection!.lord,p=r.people[i]
  check(i===lord||r.people[lord].pick!=null,'请等待主公选将')
  check(p.pick==null,'已经确认出战武将')
  check(p.offers?.includes(h)&&!r.people.some(u=>u.pick===h),'该武将已被选择或不在候选中，请重新选择')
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
    lockHero(r,lord,randomOf(r.people[lord].offers!),now)
    timedOut=false // 其他人仍享有完整的选将时间。
  }
  // 保留同一阶段的操作序号，让不同玩家可以同时确认。已锁定的选择不可更改。
  if(!timedOut&&r.people.some(p=>!p.bot&&p.pick==null))return
  for(const [i,p] of r.people.entries())if(p.pick==null)lockHero(r,i,randomOf(p.offers!),now)
  beginMatch(r,now)
}
export function expire(r:Room,now=Date.now()){
  if(!r.deadline||now<r.deadline)return false
  if(r.phase==='draft'){finishDraft(r,now,true);return true}
  if(r.phase!=='classic')return false
  const d=r.classic!,i=d.wait!.i
  classicMove(d,i,autoClassic(classicView(d,i),!r.people[i].bot,r.difficulty))
  scheduleClassic(r,now)
  return true
}
export function command(r:Room,i:number,a:Intent,now=Date.now()){
  check(a&&typeof a.id==='string'&&a.id.length>0&&a.id.length<90,'操作标识无效')
  check(r.people[i]&&!r.people[i].bot,'席位无效')
  const stamp=i+':'+a.id
  if(r.receipts.includes(stamp))return
  check(!r.deadline||now<r.deadline,'本阶段已结束')
  check(a.key===r.key,'对局已更新，请重新选择')
  const host=r.host===i
  if(r.phase==='draft'&&a.type==='choose'){
    check(a.hero!=null,'请选择武将')
    lockHero(r,i,a.hero,now)
    finishDraft(r,now)
  }else if(r.phase==='lobby'&&a.type==='choose'&&r.code){
    check(allowsPicking(r),'本局武将随机分配，不能自选')
    check(r.size<4,'身份局开局后由主公先选')
    const seat=r.people[i]
    check(!seat.ready&&seat.offers&&a.hero!=null&&seat.offers.includes(a.hero)&&!r.people.some((p,j)=>j!==i&&p.pick===a.hero),'该武将不可选，请重新选择')
    seat.pick=a.hero
    dealOffers(r)
  }else if(r.phase==='lobby'&&host&&a.type==='heroPick'&&r.code&&r.variant==='classic'){
    check(typeof a.allowHeroPick==='boolean','选将设置无效')
    if(a.allowHeroPick!==allowsPicking(r)){
      r.allowHeroPick=a.allowHeroPick
      resetDraft(r)
    }
  }else if(r.phase==='lobby'&&host&&a.type==='difficulty'){
    check(a.difficulty&&['easy','normal','hard'].includes(a.difficulty),'难度无效')
    r.difficulty=a.difficulty
  }else if(r.phase==='lobby'&&host&&a.type==='resize'){
    check(a.size!=null&&Number.isInteger(a.size)&&a.size>=Math.max(r.variant==='nation'?4:2,r.people.length)&&a.size<=(r.variant==='nation'?8:12),'人数不适用')
    r.size=a.size
    r.people.forEach(p=>p.ready=false)
    dealOffers(r)
    r.key++
  }else if(r.phase==='lobby'&&host&&a.type==='swap'){
    const j=a.seat,k=a.other
    check(j!=null&&k!=null&&j!==k&&Number.isInteger(j)&&Number.isInteger(k)&&r.people[j]&&r.people[k],'请选择两个不同席位')
    const old=r.people[i]
    ;[r.people[j],r.people[k]]=[r.people[k],r.people[j]]
    r.host=r.people.indexOf(old)
    r.people.forEach(p=>p.ready=false)
    r.key++
  }else if(r.phase==='lobby'&&a.type==='ready'&&!host)r.people[i].ready=!r.people[i].ready
  else if(r.phase==='lobby'&&a.type==='start'&&host){
    check(r.people.every((p,j)=>p.online&&(j===i||p.ready)),'请等待所有真人玩家准备')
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
