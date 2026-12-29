import {officers,deputyId} from './book.ts'
import {series} from './expansion.ts'
import {check} from './validation.ts'

export type HeroPool={active:number[],bans:number[],cap:number,same:boolean,weights?:number[],guarantee?:number,redraws?:number,free?:boolean}
export const allHeroIds=officers.map((_,i)=>i).filter(i=>i!==deputyId)
export const standardPool=():HeroPool=>({active:[0],bans:[],cap:0,same:false})
export const presets:Record<string,HeroPool>={
  标准场:standardPool(),
  混合场:{...standardPool(),active:[0,1,2,3],cap:2},
  '纯 SP':{...standardPool(),active:[2]},
  全神场:{...standardPool(),active:[3]},
  全开:{...standardPool(),active:series.map((_,i)=>i)}
}
export const poolIds=(r:HeroPool)=>allHeroIds.filter(h=>r.active.includes(officers[h].group)&&!r.bans.includes(h))
const divine=(id:number)=>officers[id].group===3
const key=(r:HeroPool,id:number)=>r.same?id:officers[id].person
// 先占用可由普通版本填充的席位。只有剩余的独占人物才消耗神将名额。
function seats(r:HeroPool,available:number[],used:number){
  const ordinary=new Set(available.filter(h=>!divine(h)).map(h=>key(r,h)))
  const gods=new Set(available.filter(h=>divine(h)&&!ordinary.has(key(r,h))).map(h=>key(r,h)))
  return ordinary.size+Math.min(gods.size,r.cap?Math.max(0,r.cap-used):Infinity)
}
export const capacity=(r:HeroPool)=>seats(r,poolIds(r),0)
export function poolError(r:HeroPool,n:number){
  const count=capacity(r)
  return count<n?'武将池仅够 '+count+' 席，还差 '+(n-count)+' 席，请增加系列、放宽限制或减少人数':''
}
export function readPool(raw:unknown,n:number):HeroPool{
  const r=raw as HeroPool
  const valid=(ids:number[],allowed:number[])=>Array.isArray(ids)&&ids.length<=allowed.length&&new Set(ids).size===ids.length&&ids.every(i=>allowed.includes(i))
  check(r&&typeof r.same==='boolean'&&Number.isInteger(r.cap)&&r.cap>=0&&r.cap<=12&&
    valid(r.active,series.map((_,i)=>i))&&valid(r.bans,allHeroIds),'武将池配置无效')
  const sorted=(ids:number[])=>[...ids].sort((a,b)=>a-b)
  const pool:HeroPool={active:sorted(r.active),bans:sorted(r.bans),cap:r.cap,same:r.same}
  if(r.weights!==undefined){
    check(Array.isArray(r.weights)&&r.weights.length===series.length&&r.weights.every(x=>Number.isInteger(x)&&x>=1&&x<=5),'系列权重无效')
    if(r.weights.some(x=>x!==1))pool.weights=[...r.weights]
  }
  if(r.free!==undefined)check(typeof r.free==='boolean','选将方式无效')
  if(r.free)pool.free=true
  if(r.redraws!==undefined){
    check(Number.isInteger(r.redraws)&&r.redraws>=0&&r.redraws<=3,'换将次数无效')
    if(r.redraws)pool.redraws=r.redraws
  }
  if(r.guarantee!==undefined){
    check(Number.isInteger(r.guarantee)&&pool.active.includes(r.guarantee),'保底系列未启用')
    pool.guarantee=r.guarantee
  }
  const error=poolError(pool,n)
  check(!error,error)
  return pool
}
export function candidates(r:HeroPool,n:number,locked:number[]=[]){
  const ids=poolIds(r)
  check(locked.every(h=>ids.includes(h)),'武将不在本局武将池')
  const taken=new Set(locked.map(h=>key(r,h))),used=locked.filter(divine).length
  check(locked.length===taken.size&&(!r.cap||used<=r.cap),'同名武将或神将名额冲突')
  const free=ids.filter(h=>!taken.has(key(r,h))&&(!divine(h)||!r.cap||used<r.cap))
  // 仅神将可能占掉另一个人物必需的名额，提前排除会让余下座位无将可选的分支。
  return free.filter(h=>!divine(h)||!r.cap||seats(r,free.filter(v=>key(r,v)!==key(r,h)),used+1)>=n-locked.length-1)
}
export function canComplete(r:HeroPool,n:number,locked:number[]){
  const taken=new Set(locked.map(h=>key(r,h))),used=locked.filter(divine).length
  const free=poolIds(r).filter(h=>!taken.has(key(r,h)))
  return seats(r,free,used)>=n-locked.length
}
export function poolName(r:HeroPool){
  return Object.keys(presets).find(k=>!r.weights&&!r.same&&!r.bans.length&&presets[k].cap===r.cap&&presets[k].active.join()===r.active.join())||
    (r.active.length===1?series[r.active[0]]:'自定义 '+r.active.length+' 系列')
}

// 牌级相对权重。正式开局传入可重放的随机游标，候选阶段由房间生成。
export function weighted(pool:HeroPool|undefined,ids:number[],roll:(n:number)=>number){
  check(ids.length,'没有合法候选')
  const weight=(h:number)=>pool?.weights?.[officers[h].group]??1
  let ticket=roll(ids.reduce((n,h)=>n+weight(h),0))
  return ids.find(h=>(ticket-=weight(h))<0)!
}
export function offerSet(pool:HeroPool|undefined,ids:number[],limit:number,keep:number[],avoid:number[],frequency:Map<number,number>,roll:(n:number)=>number,pick?:number){
  if(pool?.free)return [...ids]
  const result=[...new Set(keep)].filter(h=>ids.includes(h)).slice(0,limit)
  const guaranteed=(h:number)=>officers[h].group===pool?.guarantee
  // A reserved officer can become available again when another player leaves.
  if(result.length===limit&&ids.some(guaranteed)&&!result.some(guaranteed)){
    const index=result.findIndex(h=>h!==pick)
    if(index!==-1)result.splice(index,1)
  }
  while(result.length<Math.min(limit,ids.length)){
    let options=ids.filter(h=>!result.includes(h))
    if(!result.some(guaranteed)&&options.some(guaranteed))options=options.filter(guaranteed)
    if(options.some(h=>!avoid.includes(h)))options=options.filter(h=>!avoid.includes(h))
    const min=Math.min(...options.map(h=>frequency.get(h)??0))
    const h=weighted(pool,options.filter(h=>(frequency.get(h)??0)===min),roll)
    result.push(h)
    frequency.set(h,min+1)
  }
  return result
}
