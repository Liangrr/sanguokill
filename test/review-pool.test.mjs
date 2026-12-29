import {test} from 'node:test'
import assert from 'node:assert/strict'
import {poolIds,presets,capacity,candidates,offerSet,readPool,weighted} from '../shared/pool.ts'
import {officers} from '../shared/book.ts'
import {room,guest,command,snapshot,expire,dealOffers} from '../shared/room.ts'
import {newClassic} from '../shared/classic.ts'
const all=poolIds(presets.全开)
const id=name=>officers.findIndex(p=>p.name===name)
const small=['神赵云','神关羽','神陆逊','赵云','界赵云','刘备','SP赵云','马超'].map(id)
const pool=(cap=1,same=false)=>({...presets.全开,cap,same,bans:all.filter(h=>!small.includes(h))})
let serial=0
const send=(r,i,type,more={})=>command(r,i,{key:r.key,id:String(++serial),type,...more},1200)
function lobby(n,p){
  const r=room('132487',n,'甲');r.roster=p
  while(r.people.length<n)r.people.push(guest('乙'))
  dealOffers(r)
  return r
}
// Independent subset enumeration checks the capacity calculation without using the picker.
function possible(p){
  const result=[]
  for(let mask=0;mask<1<<small.length;mask++){
    const set=small.filter((_,i)=>mask&(1<<i))
    if(p.cap&&set.filter(h=>officers[h].group===3).length>p.cap)continue
    if(!p.same&&new Set(set.map(h=>officers[h].person)).size<set.length)continue
    result.push(set)
  }
  return result
}
test('31 枚举多版本小池，容量等于可行组合的最大席数',()=>{
  for(const same of [true,false])for(const cap of [0,1,2,3]){
    const p=pool(cap,same)
    assert.equal(capacity(p),Math.max(...possible(p).map(s=>s.length)))
  }
})
test('32 抽查每个可行前缀，候选不浪费最后神将名额',()=>{
  for(const same of [true,false])for(const cap of [1,2]){
    const p=pool(cap,same),groups=possible(p)
    for(let n=2;n<=capacity(p);n++){
      const full=groups.filter(s=>s.length===n)
      for(const used of groups.filter(s=>s.length<n)){
        const choices=full.filter(s=>used.every(h=>s.includes(h)))
        if(choices.length)assert.deepEqual(new Set(candidates(p,n,used)),new Set(choices.flat().filter(h=>!used.includes(h))))
      }
    }
  }
})
test('33 权重按每张牌分配每一个随机区间',()=>{
  const p=pool(),items=[id('神赵云'),id('SP赵云'),id('刘备')]
  p.weights=[1,1,3,5,...Array(12).fill(1)]
  const draws=Array.from({length:9},(_,i)=>weighted(p,items,n=>{assert.equal(n,9);return i}))
  assert.deepEqual(draws,items.flatMap((h,i)=>Array([5,3,1][i]).fill(h)))
})
test('34 保存候选重复或越界时应去重补齐',()=>{
  const ids=small.slice(0,5)
  const choices=offerSet(pool(),ids,3,[ids[0],ids[0],-1,ids[1]],[],new Map(),()=>0)
  assert.equal(new Set(choices).size,3)
  assert.ok(choices.every(h=>ids.includes(h)))
})
test('35 非法保底与错误权重不得写入房间',()=>{
  for(const p of [{...presets.标准场,guarantee:3},{...pool(),weights:[0]},{...pool(),redraws:4},{...pool(),active:[3,3]}]){
    assert.throws(()=>readPool(p,2))
  }
})
test('36 候选保底与换将并用时优先未展示过的新武将',()=>{
  const p={...pool(0,true),guarantee:3}
  for(const one of [small.slice(0,3),[small[0],small[3],small[4]]]){
    const two=offerSet(p,small,3,[],one,new Map(),()=>0)
    assert.ok(two.some(h=>officers[h].group===3))
    const allGodsSeen=small.filter(h=>officers[h].group===3).every(h=>one.includes(h))
    assert.equal(two.filter(h=>one.includes(h)).length,Number(allGodsSeen))
  }
})
test('37 极小全池自选，主公超时后仍可由其余真人锁将',()=>{
  const r=lobby(4,{...pool(),free:true})
  for(let i=1;i<4;i++)send(r,i,'ready')
  send(r,0,'start')
  assert.ok(expire(r,r.deadline))
  const waiting=r.people.flatMap((p,i)=>p.pick==null?[i]:[])
  assert.equal(waiting.length,3)
  for(const i of waiting){
    const v=snapshot(r,i)
    command(r,i,{key:v.key,type:'choose',hero:v.draft[0],id:'pick'+i},r.deadline-1000)
  }
  assert.equal(r.phase,'classic')
  assert.equal(new Set(r.classic.ps.map(p=>officers[p.hero].person)).size,4)
})
test('38 全池模式取消后重新发牌，不残留原将和换将次数',()=>{
  const r=lobby(2,{...pool(),free:true})
  send(r,0,'choose',{hero:snapshot(r,0).draft[0]})
  send(r,0,'roster',{roster:{...pool(),redraws:2}})
  const v=snapshot(r,0)
  assert.equal(v.pick,undefined);assert.equal(v.redraws,2);assert.equal(v.draft.length,3)
})
test('39 固定禁将仅影响本房候选，不应改写预设武将池',()=>{
  const r=lobby(3,presets.标准场)
  r.serverBans=[id('赵云')]
  send(r,0,'roster',{roster:{...presets.标准场,free:true}})
  assert.ok(snapshot(r,0).draft.every(h=>!r.serverBans.includes(h)))
  assert.deepEqual(presets.标准场.bans,[])
})
test('40 已开局的固定选将独立于外部选将数组',()=>{
  const picks=[id('赵云'),id('刘备')],d=newClassic(2,undefined,false,301,false,picks,2,presets.标准场)
  picks[0]=id('关羽')
  assert.equal(d.picks[0],d.ps[0].hero)
})
