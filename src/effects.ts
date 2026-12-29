import {catalog,officers as heroes} from '../shared/book'
import type {TableEvent} from '../shared/classic'
import type {Box} from './table-layout'

const groups={
  cut:'杀 武神 冲阵 往烈 烈弓 破军 义绝 无前 追击 武圣 龙胆 铁骑 贯石斧 激将',
  storm:'雷杀 雷击 鬼道 龙魂 闪电 鬼才',
  blaze:'火杀 业炎 绽火 狂风 龙怒 火攻 朱雀羽扇 刚烈',
  volley:'万箭齐发 麒麟弓 诸葛连弩',
  shock:'南蛮入侵 神愤 威震 强袭 摧克 义勇 伪溃 咆哮 苦肉 裸衣 耀武',
  clash:'决斗 借刀杀人 离间 雌雄双股剑 无双',
  block:'无懈可击 大雾 怀橘 天香 护驾 谦逊 空城 八卦阵 仁王盾 藤甲 白银狮子 克己',
  dodge:'闪 倾国 流离',
  heal:'桃 涅槃 良助 狂骨 返乡 琴音 怀柔 桃园回复 桃园结义 救援 仁德 青囊 结姻 急救',
  bind:'铁索连环 连环 结营 同疾',
  gain:'无中生有 归心 涉猎 好施 劫营 夺锐 绝境 五谷丰登 取牌 反馈 顺手牵羊 突袭 遗计 奸雄 天妒 集智 制衡 重铸 英姿 连营 枭姬 闭月 聚众',
  break:'过河拆桥 三恇 离魂 魄袭 挑衅 攻心 奇袭 寒冰剑',
  seal:'乐不思蜀 兵粮寸断 国色 反间 妄尊',
  spirit:'酒 洛神 观星 奇才 马术'
}
type Family=keyof typeof groups
const effectMap=new Map<string,Family>()
for(const [key,list] of Object.entries(groups))for(const name of list.split(' '))effectMap.set(name,key as Family)
export const skills=new Set(heroes.flatMap(h=>h.skills.map(([n])=>n.split('（')[0])))
export function family(name:string){
  return effectMap.get(name)??(catalog[name]?.type==='武器'?'cut':'spirit')
}
const tau=2*Math.PI
type Point={x:number,y:number}
type Ctx=CanvasRenderingContext2D
const center=(r:Box)=>({x:r.x+r.w/2,y:r.y+r.h/2})
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t
const bound=(x:number)=>Math.min(1,Math.max(0,x))
const fall=(t:number)=>1-(1-bound(t))**3
const polar=(angle:number,length:number):Point=>({x:Math.cos(angle)*length,y:Math.sin(angle)*length})
function stroke(c:Ctx,color:string,width:number,pts:Point[]){
  c.strokeStyle=color;c.lineWidth=width;c.beginPath()
  for(const [i,p] of pts.entries())i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y)
  c.stroke()
}
function halo(c:Ctx,x:number,y:number,r:number,hue:string){
  const g=c.createRadialGradient(x,y,0,x,y,r)
  g.addColorStop(0,'#fffad9');g.addColorStop(.14,hue);g.addColorStop(1,hue+'00')
  c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2)
}
function ring(c:Ctx,r:number,color:string,w:number){
  c.beginPath();c.arc(0,0,r,0,tau);c.strokeStyle=color;c.lineWidth=w;c.stroke()
}
function sparks(c:Ctx,t:number,hue:string,count=22){
  c.save()
  for(let i=0;i<count;i++){
    const a=i*2.4,delay=i%4*.045,r=(36+(i*73)%68)*fall(t-delay)
    if(t<delay)continue
    stroke(c,i%3?hue:'#fffac1',1+2*(i%8)/8,[polar(a,r*.78),polar(a,r)])
  }
  c.restore()
}
function saber(c:Ctx,t:number,hue:string,rotation:number){
  c.save();c.rotate(rotation);c.scale(fall(t*2.7),1)
  c.shadowColor=hue;c.shadowBlur=10
  c.beginPath();c.moveTo(-125,20);c.quadraticCurveTo(-8,-26,123,9);c.quadraticCurveTo(10,-12,-125,20)
  c.fillStyle=hue;c.fill()
  stroke(c,'#fffce5',2,[{x:-80,y:6},{x:0,y:-4},{x:94,y:4}])
  c.restore()
}
function emblem(c:Ctx,t:number,hue:string,mark:string){
  c.save()
  const r=42+23*fall(t*3)
  c.rotate(t*1.7)
  ring(c,r,hue,2);ring(c,r-6,'#fff4ad',1)
  for(let j=0;j<8;j++){
    c.rotate(tau/8)
    for(let k=0;k<3;k++){
      const y=r-13-k*4
      stroke(c,hue,2.7,[{x:-11,y},{x:11,y}])
      if(j&(1<<k))stroke(c,'#685037',3,[{x:-1.5,y},{x:1.5,y}])
    }
  }
  c.restore()
  c.textAlign='center';c.textBaseline='middle';c.font='52px "Ma Shan Zheng", serif'
  c.shadowBlur=6;c.shadowColor='#391604';c.fillStyle='#fff5c3';c.fillText(mark,0,0)
}
function burst(c:Ctx,f:Family,t:number,n:string){
  const hue=({storm:'#70cfff',blaze:'#ff6018',block:'#5be7f6',dodge:'#9bfff8',heal:'#8df796',seal:'#ff5944',bind:'#cfdeef',gain:'#ffce63',break:'#ff8140',shock:'#ff9648'} as Partial<Record<Family,string>>)[f]??'#ffcc63'
  c.lineCap='round';c.lineJoin='round'
  c.save();c.globalAlpha*=.68*(1-t)
  halo(c,0,0,85,hue)
  c.restore()
  switch(f){
    case 'storm':{
      const flicker=Math.floor(t*10)
      for(let j=0;j<3;j++){
        const pts=Array.from({length:13},(_,i)=>({x:(12-i)*(j-1)*5+Math.sin(i*41+flicker*3+j)*Math.min(18,(12-i)*7),y:(i-12)*20}))
        stroke(c,'#326df5a8',j===1?14:6,pts)
        stroke(c,'#9ae6ff',j===1?7:2,pts);stroke(c,'white',j===1?3:1,pts)
      }
      sparks(c,t,hue);break
    }
    case 'blaze':
      for(let i=0;i<25;i++){
        const p=(t*1.7+i*.137)%1, x=Math.cos(i*13)*65*(1-p)+Math.sin(p*8)*11
        halo(c,x,42-p*138,8+(1-p)*31,i%3?'#ff5819':'#ffbd23')
      }
      saber(c,t,'#ffc34c',-.78);break
    case 'cut':case 'clash':case 'break':
      saber(c,t,hue,-.72)
      if(f!=='cut'&&t>.13)saber(c,t-.13,'#ffecc0',.72)
      sparks(c,t,hue)
      if(f==='break')for(let i=0;i<12;i++){
        const p=polar(i*2.4,fall(t)*98)
        c.fillStyle=i%2?'#754423':'#f5d18b';c.fillRect(p.x,p.y,6+i%5,3+i%7)
      }
      break
    case 'dodge':
      for(let i=0;i<3;i++){
        c.beginPath();c.strokeStyle=i%2?'#fffdf4':hue;c.lineWidth=4-i
        c.arc(0,0,28+i*13+t*27,t*7+i*2,t*7+i*2+2.8);c.stroke()
      }
      sparks(c,t,hue,12);break
    case 'heal':
      for(let i=0;i<14;i++){
        const y=(t+i*.17)%1, x=62*Math.sin(i*4.3+y*1.5)
        c.save();c.translate(x,74-160*y);c.rotate(y*5+i)
        c.fillStyle=i%2?'#ffb1be':'#ffe0d2'
        c.beginPath();c.ellipse(0,0,4,9,0,0,tau);c.fill();c.restore()
      }
      c.shadowColor='#16863d';c.shadowBlur=9;c.fillStyle='#dbffb3'
      c.fillRect(-5,-24,10,48);c.fillRect(-24,-5,48,10)
      break
    case 'bind':
      c.rotate(-.35)
      for(let i=-5;i<=5;i++){
        const x=i*17+(i>0?1:-1)*100*(1-fall(t*2.8))
        c.beginPath();c.ellipse(x,0,13,i%2?3:9,0,0,tau)
        c.strokeStyle='#352619';c.lineWidth=8;c.stroke();c.strokeStyle=hue;c.lineWidth=3;c.stroke()
      }
      break
    case 'volley':
      for(let i=0;i<9;i++){
        const p=bound((t-i*.055)*3)
        c.save();c.translate(38*Math.sin(i*4)+(1-p)*155,(p-1)*320+29*Math.cos(i*7));c.rotate(.5)
        stroke(c,'#321908',5,[{x:0,y:-100},{x:0,y:0}])
        stroke(c,'#ffcd61',2,[{x:0,y:-110},{x:0,y:0}])
        c.fillStyle='#fffad5';c.beginPath();c.moveTo(0,9);c.lineTo(-6,-10);c.lineTo(6,-10);c.fill()
        if(p===1)halo(c,0,0,11,hue)
        c.restore()
      }
      break
    case 'shock':
      for(let j=0;j<3;j++){
        const r=fall(t-j*.11)*145
        if(r>0){c.save();c.scale(1,.49);ring(c,r,hue,5-j);c.restore()}
      }
      sparks(c,t,hue,35);break
    case 'gain':case 'spirit':
      for(let i=0;i<17;i++){
        const p=polar(i*2.4+t*3,(1-t)*(90+i%7*4))
        halo(c,p.x,p.y,7,hue)
      }
      if(f==='spirit')ring(c,fall(t)*70,hue,2)
      break
    case 'seal':case 'block':
      emblem(c,t,hue,n==='无懈可击'?'御':n[0]);break
  }
}
export type Visual={event:TableEvent,origin?:Point,at:number,duration:number}
export function renderFx(c:Ctx,fx:Visual,now:number,seats:Box[],alive:boolean[],w:number,h:number,still=false){
  const {event:e,origin}=fx
  if(!seats[e.by])return
  const t=still?.44:bound((now-fx.at)/fx.duration),n=e.name.replace(/^(代出|打出)/,''),f=family(n)
  const user=center(seats[e.by]),local=skills.has(n),all=n==='万箭齐发'||n==='南蛮入侵'||n==='桃园结义'
  const targets=all&&seats.length>1?seats.map((_,i)=>i).filter(i=>alive[i]&&(i!==e.by||n==='桃园结义')):e.targets.length?e.targets:[e.by]
  const opacity=bound((1-t)*3.6)*bound(t*18)
  for(const i of targets){
    if(!seats[i])continue
    const to=center(seats[i])
    c.save();c.globalAlpha=opacity
    c.translate(to.x,to.y)
    const scale=Math.max(.44,Math.min(1.9,seats[i].w/144))
    c.scale(scale,scale)
    if(!still)burst(c,f,t,n)
    else ring(c,68,'#ffe49e',3)
    c.restore()
  }
  if(!still&&f==='gain'){
    const count=n==='无中生有'?2:1
    for(let i=0;i<count;i++){
      const start=origin??(e.targets.length&&['反馈','顺手牵羊','突袭'].includes(n)?center(seats[e.targets[i]??e.targets[0]]):{x:w*.88,y:h*.1})
      const k=bound((t-i*.12)*1.22),s=Math.min(h/720,w/640)
      c.save();c.globalAlpha=opacity
      const at=(t:number)=>({x:lerp(start.x,user.x,t)+i*25,y:lerp(start.y,user.y,t)-Math.sin(t*Math.PI)*h*.15})
      const head=at(k)
      if(origin){
        const trail=Array.from({length:10},(_,j)=>at(Math.max(0,k-.022*j)))
        const last=trail.at(-1)!
        const gradient=c.createLinearGradient(head.x,head.y,last.x,last.y)
        gradient.addColorStop(0,'#fffad8');gradient.addColorStop(.48,'#ffbf3d');gradient.addColorStop(1,'#fba22200')
        c.strokeStyle=gradient;c.lineWidth=4*s;c.beginPath()
        for(const p of trail)c.lineTo(p.x,p.y)
        c.stroke()
      }
      c.translate(head.x,head.y)
      c.rotate(.24-k*.46);c.scale(s,s)
      c.shadowColor='#eac676';c.shadowBlur=11;c.fillStyle='#642918'
      c.fillRect(-23,-32,46,64);c.strokeStyle='#ffe397';c.lineWidth=2;c.strokeRect(-23,-32,46,64)
      c.strokeRect(-19,-28,38,56);c.rotate(.785);c.strokeRect(-10,-10,20,20)
      c.restore()
    }
  }
  if(local||n==='重铸'){
    const size=Math.max(18,Math.min(w*.051,h*.043,58))
    const x=Math.max(size*2.4,Math.min(w-size*2.4,user.x)),y=user.y<h/2?user.y+seats[e.by].h*.42:user.y-seats[e.by].h*.34
    c.save();c.globalAlpha=opacity;c.translate(x,y-14*fall(t))
    const g=c.createLinearGradient(-size*2.7,0,size*2.7,0)
    g.addColorStop(0,'#13090600');g.addColorStop(.25,'#221407eb');g.addColorStop(.75,'#221407eb');g.addColorStop(1,'#13090600')
    c.fillStyle=g;c.fillRect(-size*2.7,-size*.72,size*5.4,size*1.41)
    c.font=size+'px "Ma Shan Zheng", serif';c.textAlign='center';c.textBaseline='middle'
    c.fillStyle='#ffe286';c.shadowBlur=5;c.shadowColor='#ec5c0b';c.fillText(n,0,0)
    c.restore()
  }
}
