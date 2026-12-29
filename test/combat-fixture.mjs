import {card,pack,newClassic,classicMove,classicView,roles} from '../shared/classic.ts'
import {officers} from '../shared/book.ts'
const hero=name=>officers.findIndex(h=>h.name===name)
export function setup(names,hands=[],gears=[],hp=[],marks=[]){
 const d=newClassic(names.length,11,false,145), cards=new Set(pack.keys())
 function id(s){const v=[...cards].find(i=>typeof s==='function'?s(i):card(i)===s); if(v==null)throw Error(s+' missing');cards.delete(v);return v}
 for(const [i,n] of names.entries()){
  const h=hero(n),role=roles(names.length)[i],max=officers[h].hp+Number(['主公','地主'].includes(role))
  Object.assign(d.ps[i],{hero:h,role,hp:hp[i]??max,max,gear:(gears[i]||[]).map(id),hand:(hands[i]||[]).map(id),marks:marks[i]||{}})
 }
 d.log=[];d.deck=[...cards]
 const move=(id,ids=[],targets=[])=>classicMove(d,d.wait.i,{id,ids,targets})
 d.tasks.unshift(d.wait.job);move('end')
 return {d,move,p:d.ps,view:()=>classicView(d,d.wait.i)}
}
