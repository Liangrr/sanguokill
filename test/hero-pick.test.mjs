import {test} from 'node:test'
import assert from 'node:assert/strict'
import {command,convertToBot,dealOffers,expire,guest,room,snapshot} from '../shared/room.ts'
import {replayClassic} from '../shared/classic.ts'

test('旧房间默认可选，关闭后清空选择，随机开局与再来一局均不使用旧选将',()=>{
  for(let n=2;n<=12;n++){
    const r=room('123456',n,'甲')
    r.people.push(guest('乙'))
    let seq=0
    const act=(i,type,extra={})=>command(r,i,{type,id:String(++seq),key:r.key,...extra})
    dealOffers(r)
    assert.equal(snapshot(r,0).allowHeroPick,true)
    if(n<4)for(const i of [0,1])act(i,'choose',{hero:snapshot(r,i).draft[0]})
    else for(const i of [0,1])assert.equal(snapshot(r,i).draft,undefined)
    act(1,'ready')
    act(0,'heroPick',{allowHeroPick:false})
    assert.ok(r.people.every(p=>!p.ready&&p.pick===undefined&&p.offers===undefined))
    act(1,'ready')
    const key=r.key
    act(0,'heroPick',{allowHeroPick:false})
    assert.equal(r.key,key)
    assert.equal(r.people[1].ready,true)
    // Even a stale restored seat cannot submit a pick or influence the shuffle.
    Object.assign(r.people[0],{pick:0,offers:[0,1,2]})
    assert.equal(snapshot(r,0).draft,undefined)
    assert.throws(()=>act(0,'choose',{hero:1}),/不能自选/)
    act(0,'start')
    assert.equal(r.classic.picks,undefined)
    assert.equal(new Set(r.classic.ps.map(p=>p.hero)).size,n)
    assert.deepEqual(replayClassic(r.classic),r.classic)
    r.phase='end';r.deadline=0
    act(0,'again')
    assert.equal(snapshot(r,0).allowHeroPick,false)
    assert.equal(snapshot(r,1).draft,undefined)
    act(0,'heroPick',{allowHeroPick:true})
    for(const i of [0,1]){
      assert.equal(snapshot(r,i).draft?.length,n<4?3:undefined)
      assert.equal(snapshot(r,i).pick,undefined)
    }
  }
})
test('国战和单人演练不接受好友房选将设置',()=>{
  for(const r of [room('123456',6,'甲','nation'),room('',2,'甲','classic',5)]){
    assert.throws(()=>command(r,0,{type:'heroPick',allowHeroPick:true,key:r.key,id:'toggle'}))
    command(r,0,{type:'start',key:r.key,id:'start'})
    if(r.code)assert.ok(r.classic.ps.every(p=>p.second!=null))
    else assert.equal(r.classic.ps[0].hero,5)
  }
})

function fullTable(n){
  const r=room('123456',n,'房主')
  while(r.people.length<n)r.people.push({...guest('来宾'),ready:true})
  let next=0
  const send=(i,type,hero)=>command(r,i,{type,hero,id:String(++next),key:r.key},1000)
  return {r,send}
}
test('身份局开局前无候选，主公五选一锁定后才给其余每人三名，身份和候选保密',()=>{
  for(let n=4;n<=12;n++){
    const {r,send}=fullTable(n)
    r.people[0].offers=[0,1,2];r.people[0].pick=1
    dealOffers(r)
    assert.ok(r.people.every((p,i)=>!p.offers&&p.pick==null&&!snapshot(r,i).draft))
    assert.throws(()=>send(0,'choose',1))
    send(0,'start')
    const {lord,roles}=r.selection
    const five=snapshot(r,lord).draft
    assert.equal(new Set(five).size,5)
    assert.equal(roles[lord],'主公')
    const others=r.people.map((_,i)=>i).filter(i=>i!==lord)
    for(const i of others){
      const v=snapshot(r,i)
      assert.equal(v.classic,null)
      assert.equal(v.selection.role,roles[i])
      assert.ok(!('roles' in v.selection)&&!('seed' in v.selection))
      assert.ok(!v.draft&&!r.people[i].offers)
      assert.throws(()=>send(i,'choose',five[0]))
    }
    assert.throws(()=>send(lord,'choose',25))
    assert.throws(()=>send(r.host,'start'))
    const first={type:'choose',hero:five[4],key:r.key,id:'confirm'}
    command(r,lord,first,1000)
    command(r,lord,first,1001)
    assert.throws(()=>send(lord,'choose',five[0]))
    assert.equal(snapshot(r,lord).pick,five[4])
    const offered=others.flatMap(i=>{
      const v=snapshot(r,i)
      assert.equal(v.selection.lordHero,five[4])
      assert.equal(new Set(v.draft).size,3)
      assert.ok(!v.draft.includes(five[4]))
      return v.draft
    })
    assert.equal(new Set(offered).size,Math.min(26,3*others.length))
    for(const i of others){
      assert.equal(r.classic,null)
      send(i,'choose',snapshot(r,i).draft[2])
    }
    assert.equal(r.classic.turn,lord)
    assert.deepEqual(r.classic.ps.map(p=>p.role),roles)
    assert.equal(r.classic.ps[lord].hero,five[4])
    assert.equal(new Set(r.classic.ps.map(p=>p.hero)).size,n)
    assert.ok(!r.selection&&r.people.every(p=>!p.offers&&p.pick==null))
  }
})
test('12 人同时确认重叠候选，保留另一席其余两张与截止时间，旧请求不生效',()=>{
  const {r,send}=fullTable(12)
  send(0,'start')
  const {lord}=r.selection
  send(lord,'choose',r.people[lord].offers[0])
  const all=r.people.flatMap(p=>p.offers??[])
  const shared=all.find((h,i)=>all.indexOf(h)!==i)
  const [a,b]=r.people.flatMap((p,i)=>p.offers?.includes(shared)?[i]:[])
  const old=snapshot(r,b)
  send(a,'choose',shared)
  assert.throws(()=>send(b,'choose',shared))
  const next=snapshot(r,b)
  assert.equal(next.deadline,old.deadline)
  assert.equal(next.key,old.key)
  assert.equal(next.draft.length,3)
  assert.ok(!next.draft.includes(shared))
  old.draft.forEach((h,j)=>{if(h!==shared)assert.equal(next.draft[j],h)})
  send(b,'choose',next.draft[0])
  assert.equal(snapshot(r,b).pick,next.draft[0])
})
test('主公超时后别人仍有完整 30 秒，二次超时自动出战，回放一致',()=>{
  const {r,send}=fullTable(8)
  send(0,'start')
  const lord=r.selection.lord,five=snapshot(r,lord).draft
  assert.equal(expire(r,30999),false)
  assert.ok(expire(r,31000))
  assert.equal(r.deadline,61000)
  const offers=r.people.map((p,i)=>i===lord?five:p.offers.slice())
  assert.ok(expire(r,61000))
  assert.ok(r.classic.ps.every((p,i)=>offers[i].includes(p.hero)))
  assert.deepEqual(replayClassic(r.classic),r.classic)
})
test('主公离开由人机代选，剩余真人离开或锁定后正常开局，重开清空上局候选',()=>{
  const {r,send}=fullTable(5)
  send(0,'start')
  const lord=r.selection.lord
  convertToBot(r,lord,1000)
  assert.equal(r.deadline,1520)
  expire(r,1520)
  const other=r.people.map((_,i)=>i).filter(i=>i!==lord)
  const h=r.people[other[0]].offers[0]
  send(other[0],'choose',h)
  for(const i of other.slice(1))convertToBot(r,i,1620)
  assert.equal(r.phase,'classic')
  assert.equal(r.classic.ps[other[0]].hero,h)
  r.phase='end';r.classic.winner='和局';r.host=other[0];r.deadline=0
  send(r.host,'again')
  assert.equal(r.phase,'lobby')
  assert.equal(snapshot(r,r.host).draft,undefined)
  send(r.host,'start')
  assert.equal(r.phase,'draft')
  assert.deepEqual(snapshot(r,r.host).selection.locked,[])
})
test('普通演练主公可不限时五选一，指定演练和专项保留原武将',()=>{
  const r=room('',5,'玩家')
  command(r,0,{type:'start',key:r.key,id:'start'})
  const v=snapshot(r,0)
  assert.equal(v.deadline,0)
  assert.equal(v.selection.role,'主公')
  assert.equal(v.draft.length,5)
  command(r,0,{type:'choose',hero:v.draft[4],key:r.key,id:'picked'})
  assert.equal(r.classic.ps[0].hero,v.draft[4])
  assert.deepEqual(replayClassic(r.classic),r.classic)
  for(const showcase of [false,true]){
    const f=room('',5,'玩家','classic',11)
    f.showcase=showcase
    command(f,0,{type:'start',key:f.key,id:'show'})
    assert.equal(f.classic.ps[0].hero,11)
  }
})
