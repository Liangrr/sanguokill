import {newClassic,classicView,autoClassic,classicMove,pack} from '../shared/classic.ts'
import {allHeroIds,presets} from '../shared/pool.ts'
import {officers} from '../shared/book.ts'
import assert from 'node:assert/strict'
const cycles=Number(process.argv[2]??1)
assert(Number.isInteger(cycles)&&cycles>0&&cycles<=100)
const results=[]
for(const level of ['normal','expert']){
  const heroes=allHeroIds.map(h=>({id:h,name:officers[h].name,games:0,wins:0,triggered:0}))
  let steps=0,draws=0
  for(let i=0;i<cycles*heroes.length;i++){
    const picks=Array.from({length:6},(_,seat)=>heroes[(i+seat*13)%heroes.length].id)
    const d=newClassic(6,undefined,false,10379+i,false,picks,2,{...presets.全开,same:true})
    while(!d.winner){
      const j=d.wait.i
      assert(d.actions.length<6000)
      classicMove(d,j,autoClassic(classicView(d,j,d.log.length),false,level));steps++
    }
    const cards=[...d.bin,...d.deck,...d.pool,...d.ps.flatMap(p=>[...p.gear,...p.hand,...p.delay])]
    assert.equal(cards.length,pack.length);assert.equal(new Set(cards).size,pack.length)
    if(d.winner==='和局')draws++
    d.ps.forEach(({hero,role},j)=>{
      const h=heroes.find(h=>h.id===hero)
      h.games++;h.wins+=Number(d.winner==='主公与忠臣'?['主公','忠臣'].includes(role):d.winner===role)
      h.triggered+=Number(d.triggered?.includes(j)??false)
    })
  }
  assert(heroes.every(h=>h.games===cycles*6))
  results.push({level,games:cycles*heroes.length,steps,draws,heroes})
}
console.log(JSON.stringify(results,null,2))
