// 只读取可公开信息。天香、流离等需要手牌或临场决定的效果留给实际结算。
export function publicDamage(base:number,element:'fire'|'thunder'|'normal',armor:string,marks:Record<string,number>={}){
  if(marks.大雾&&element!=='thunder')return 0
  const fire=element==='fire'
  let n=base+(fire?Number(armor==='藤甲')+Number(!!marks.狂风):0)
  if(armor==='白银狮子')n=Math.min(1,n)
  return Math.max(0,n-Number(!!marks.橘))
}
