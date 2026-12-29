// Reproducible stress matrix. No network, database, player input or runtime seeds.
import assert from 'node:assert/strict'
import {newClassic,classicMove,classicView,replayClassic,autoClassic,pack} from '../shared/classic.ts'
import {presets} from '../shared/pool.ts'

function exercise(randomMoves,i){
  let state=i+34238
  const rnd=n=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return Math.floor(state*n/4294967296)}
  const choose=arr=>arr[rnd(arr.length)]
  const subset=(arr,k)=>{
    const a=[...arr]
    return Array.from({length:k},()=>a.splice(rnd(a.length),1)[0])
  }
  const nation=i%8===(randomMoves?3:5),n=nation?4+i%5:2+i%11
  const level=['normal','easy','expert','hard'][(i+Math.floor(i/11))%4]
  const pool=nation?undefined:{...presets.全开,same:randomMoves||i%3!==0}
  const d=newClassic(n,undefined,nation,randomMoves?i*347+2:i*117+9,false,undefined,2,pool)
  while(!d.winner){
    const j=d.wait.i,v=classicView(d,j,d.log.length)
    assert.ok(d.actions.length<6000)
    let m
    if(!randomMoves)m=autoClassic(v,false,level)
    else if(rnd(4)===0)m=autoClassic(v,false,'expert')
    else {
      const o=choose(v.opts)
      const ids=subset(o.ids,o.min+rnd(o.max-o.min+1))
      let targets
      if(o.links){let a=Number(choose(Object.keys(o.links)));targets=[a,choose(o.links[a])]}
      else if(o.byCard)targets=[choose(o.byCard[ids[0]])]
      else targets=subset(o.targets,o.lo+rnd(Math.min(o.targets.length,o.hi)-o.lo+1))
      m={id:o.id,ids,targets}
    }
     classicMove(d,j,m)
  }
  const cards=[...d.bin,...d.deck,...d.pool,...d.ps.flatMap(p=>[...p.gear,...p.hand,...p.delay])]
  assert.equal(cards.length,pack.length)
  assert.equal(new Set(cards).size,pack.length)
  assert.ok(d.ps.every(u=>u.dead||u.hp>0))
  assert.equal(d.frames.at(-1)[0],d.log.length)
  if(i%(randomMoves?29:19)===0)assert.deepEqual(replayClassic(d),d)
  return d.actions.length
}
for(const [randomMoves,games] of [[false,1200],[true,500]]){
  let moves=0
  for(let i=0;i<games;i++){
    try{moves+=exercise(randomMoves,i)}
    catch(e){console.error({randomMoves,i});throw e}
  }
  console.log({randomMoves,games,moves})
}
