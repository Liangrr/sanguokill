// Each box is expressed in board-local pixels so the SVG paths and hit areas
// share the same coordinates, including after a mobile orientation change.
export type Box={x:number,y:number,w:number,h:number}
export const boxStyle=(r:Box)=>({left:r.x+'px',top:r.y+'px',width:r.w+'px',height:r.h+'px'})
export const numeral=(n:number)=>['零','一','二','三','四','五','六','七','八','九','十','十一','十二'][n]??String(n)
export function positions(w:number,h:number,number:number,me:number){
  const upright=w/h<1.03
  const seats:Box[]=Array(number)
  const n=number-1
  const pad=Math.max(7,Math.min(w*.015,h*.022))
  const place=(k:number,r:Box)=>{seats[(me+n-k)%number]=r}
  let middle=0,handH=0,ownH=0,ownW=0,handLeft=0,handRight=0,zoneTop=0
  if(upright){
    const rows=Math.ceil(n/4)
    const cols=Math.ceil(n/rows)
    const start=Math.max(53,Math.min(h*.091,84))
    const step=Math.min((w-pad*2)/cols, h*(rows===1?.212:.155))
    const bh=Math.min((h*(rows===3?.39:rows===2?.349:.235))/rows-9,step*1.23)
    const bw=Math.min(bh*.748,step*.89)
    for(let i=0;i<n;i++){
      const row=Math.floor(i/cols),count=Math.min(n-row*cols,cols)
      const shift=i%cols-(count-1)/2
      const wave=rows===1?Math.abs(shift)*h*.031:0
      place(i,{x:w/2+shift*step-bw/2,y:start+row*(bh+11)+wave,w:bw,h:bh})
    }
    middle=start+rows*(bh+11)+(rows===1?h*.027:0)
    handH=Math.min(h*.16,w*.30);handLeft=6;handRight=6
    ownH=Math.min(h*.222,w*.40);ownW=ownH*.727
    zoneTop=h-handH-ownH-2*pad
    seats[me]={x:w-pad-ownW,y:zoneTop,w:ownW,h:ownH}
  }else{
    const wings=n>=9?2:0,cols=n-wings
    const span=Math.min(w-2*pad,h*.413*cols)
    const unit=span/cols
    const bw=Math.min(w*.164,unit*.90,h*(n>=9?.161:.216)),bh=bw*1.395
    for(let i=0;i<n;i++){
      const side=wings&&(i===0||i===n-1)
      const j=i-wings/2
      const offset=cols===1?0:Math.abs((j-(cols-1)/2)/((cols-1)/2))
      const drop=cols<=2?.022:wings?.127:cols<=4?.155:.20
      let x=w/2+unit*(j-(cols-1)/2)-bw/2
      const y=Math.max(9,h*.022)+drop*h*offset*offset
      if(side){
        x=i===0?pad:w-pad-bw
        place(i,{x,y:Math.max(9,h*.022)+h*drop+bh+Math.max(h*.033,12),w:bw,h:bh})
      }else place(i,{x,y,w:bw,h:bh})
    }
    middle=bh+Math.max(9,h*.022)+Math.max(12,h*.031)
    ownH=Math.min(h*.315,w*.205);ownW=ownH*.735
    seats[me]={x:w-pad-ownW,y:h-pad-ownH,w:ownW,h:ownH}
    handH=Math.min(h*.244,w*.155)
    handLeft=Math.max(49,Math.min(w*.07,85))
    handRight=ownW+pad+Math.min(w*.144,h*.247)
    zoneTop=h-handH-pad
  }
  return {seats,upright,middle,handH,handLeft,handRight,zoneTop,pad,ownH,ownW}
}
export function arc(a:Box,b:Box){
  const ax=a.x+a.w/2,ay=a.y+a.h/2,bx=b.x+b.w/2,by=b.y+b.h/2
  const dx=bx-ax,dy=by-ay,dist=Math.max(1,Math.hypot(dx,dy))
  const ratio=Math.min(.49,Math.min(b.w*.60/Math.max(1,Math.abs(dx)),b.h*.56/Math.max(1,Math.abs(dy))))
  const bow=Math.min(70,dist*.125)
  return 'M '+ax+' '+ay+' Q '+((bx+ax)/2+dy/dist*bow)+' '+((ay+by)/2-dx/dist*bow)+' '+(bx-dx*ratio)+' '+(by-dy*ratio)
}
