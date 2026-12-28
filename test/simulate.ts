import assert from 'node:assert/strict'
import {newClassic,classicMove,classicView,autoClassic,pack,replayClassic} from '../shared/classic.ts'

let games=0,steps=0,picks=0
for(const nation of [false,true]){
  for(let n=nation?4:2;n<=(nation?8:12);n++){
    for(let trial=0;trial<20;trial++){
      const d=newClassic(n,undefined,nation,trial*17+n)
      while(!d.winner){
        const i=d.wait!.i,v=classicView(d,i)
        assert.ok(d.actions!.length<6000)
        classicMove(d,i,autoClassic(v))
        if(v.stage==='harvest')picks++
        steps++
      }
      const ids=[...d.bin,...d.deck,...d.pool,...d.ps.flatMap(p=>[...p.gear,...p.hand,...p.delay])]
      assert.equal(new Set(ids).size,ids.length)
      assert.equal(ids.length,pack.length)
      if(trial===0)assert.deepEqual(replayClassic(d),d)
      games++
    }
  }
}
console.log({games,steps,picks})
