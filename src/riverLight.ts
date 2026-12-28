// The artwork stays still. Coordinates below are in the paintings' original
// pixel grids (1672×941 and 941×1672), including the different ship positions.
type Brush = CanvasRenderingContext2D
type Fire = [x:number, y:number, size:number]
type Pool = [x:number, y:number, spread:number, depth:number]
const navalFires:Fire[][] = [
  [[499,685,35],[580,676,54],[619,660,47],[684,667,53],[802,671,95],[858,685,68],[902,677,41],[968,660,62],[917,548,61],[999,506,49],[688,464,31]],
  [[28,663,52],[103,640,60],[239,655,81],[299,653,75],[375,662,51],[304,559,58],[397,544,29],[185,458,29],[52,545,32]]
]
const watchFires:Fire[][] = [
  [[64,329,90],[141,392,47],[1572,439,56],[1655,384,95]],
  [[23,787,90],[78,842,49],[871,836,46],[918,808,86]]
]
const goldPaths:Pool[][] = [
  [[618,715,71,53],[833,725,90,57],[800,761,52,37]],
  [[256,681,72,68],[81,684,70,68],[328,672,59,38]]
]
const nightPaths:Pool[][] = [
  [[174,543,81,171],[1505,541,76,164],[900,472,154,304]],
  [[118,936,54,265],[829,938,58,256],[454,876,132,351]]
]
const {sin,cos,PI,min,max}=Math
const tau=2*PI
const fract=(x:number)=>x-Math.floor(x)
const clamp=(x:number)=>min(1,max(0,x))
const seed=(n:number)=>fract(sin(n*127.1+57.29)*43758.5453)

// Make the small reusable sprites once, without fetching video or touching the base image.
function sprite(w:number,h:number,paint:(c:Brush)=>void){
  const el=document.createElement('canvas')
  el.width=w;el.height=h
  paint(el.getContext('2d')!)
  return el
}
function glow(center:string,edge:string){
  return sprite(96,96,c=>{
    const g=c.createRadialGradient(48,48,0,48,48,48)
    g.addColorStop(0,center);g.addColorStop(.35,edge);g.addColorStop(1,'transparent')
    c.fillStyle=g;c.fillRect(0,0,96,96)
  })
}
const frames=48, side=64
function textures(){
  const lattice=Float32Array.from({length:256*256},(_,i)=>seed(i))
  function noise(x:number,y:number,period=256){
    const a=Math.floor(x),b=Math.floor(y)
    const u=x-a,v=y-b,i=a&255,j=(a+1)&255,k=(b&(period-1))*256,l=((b+1)&(period-1))*256
    return (lattice[k+i]*(1-u)+lattice[k+j]*u)*(1-v)+(lattice[l+i]*(1-u)+lattice[l+j]*u)*v
  }
  // Advect several noise octaves upwards. Wrap each octave at a whole
  // number of wavelengths so no flame resets abruptly when its cycle ends.
  const fire=sprite(side*frames,side,c=>{
    const img=c.createImageData(side*frames,side)
    for(let f=0;f<frames;f++){
      const time=f/frames
      for(let y=0;y<side;y++)for(let x=0;x<side;x++){
        const h=1-y/side,u=x/side-.4-.27*h
        const travel=time-h*.36
        const turb=noise(3.5*u,travel*8,8)-.5
        const drift=u+turb*.56*h+.064*sin(tau*(travel*3+u))
        const n=noise(drift*15,travel*16,16)*.62
          +noise(drift*29,travel*32,32)*.28+noise(drift*58,travel*64,64)*.1
        const heat=clamp(1.03-1.25*h-2.65*Math.abs(drift)+(n-.5)*1.72)
        const i=4*(y*frames*side+f*side+x)
        const foot=clamp((h-.035)*4.3+.46*turb)
        img.data[i]=255;img.data[i+1]=64+212*heat;img.data[i+2]=42*heat+153*heat**3
        img.data[i+3]=234*clamp(heat*2.45)*foot*clamp(h*9)*clamp((1-h)*9)*clamp(8*(.49-Math.abs(x/side-.5)))
      }
    }
    c.putImageData(img,0,0)
  })
  const vapor=sprite(256,128,c=>{
    const img=c.createImageData(256,128)
    for(let y=0;y<128;y++)for(let x=0;x<256;x++){
      let n=0
      for(let f=1;f<=16;f*=2)n+=(noise(x*f/35,y*f/35)-.46)/f
      const falloff=clamp(1-((x-128)/128)**2-((y-64)/64)**2)
      const i=4*(y*256+x)
      img.data[i]=185;img.data[i+1]=200;img.data[i+2]=209
      img.data[i+3]=255*falloff**1.6*clamp(.47+n)
    }
    c.putImageData(img,0,0)
  })
  return {fire,vapor,amber:glow('#fff1a3','#ff650653'),star:glow('#fff','#fff1a64e'),blue:glow('#baeaff','#61cdff44')}
}
let cache:ReturnType<typeof textures>|undefined

function blit(c:Brush,img:HTMLCanvasElement,x:number,y:number,w:number,h:number,alpha:number){
  c.globalAlpha=clamp(alpha)
  c.drawImage(img,x-w/2,y-h/2,w,h)
}
function fires(c:Brush,t:number,points:Fire[],night:boolean){
  const {fire,amber,vapor}=cache!
  for(const [x,y,s] of points){
    const wind=sin(3.1*t+x)+.48*sin(7.3*t+y)
    const h=s*(1.17+.14*wind)
    blit(c,amber,x,y-h*.22,s*2.8,s*2.5,(night ? .18 : .23)+wind*.079)
    for(let i=0;i<3;i++){
      const age=fract(t*.19+i/3+seed(x))
      blit(c,vapor,x+(age*1.06+.08)*s,y-s*(.43+1.48*age),s*(1.3+age),s*(.79+age),.23*sin(age*PI))
    }
    c.globalAlpha=night ? .79 : .72
    const f=Math.floor(fract(t*(.49+seed(y)*.19)+seed(x))*frames)
    c.drawImage(fire,f*side,0,side,side,x-s*.50,y-h*.86,s*1.17,h)
    // Small coals entrained in the plume.
    for(let i=0;i<6;i++){
      const p=fract(t*(.42+seed(i+x)*.44)+seed(i+y))
      blit(c,amber,x+s*(p*.45+.12*sin(8*p+i)+seed(i+x)*.42-.2),y-s*(.1+1.07*p),5,8,.96*sin(PI*p))
    }
  }
}

// Specular wavelets. Crests travel toward the viewer, spreading and breaking up
// in perspective. The last reflection on the night river is cold skylight.
function reflections(c:Brush,t:number,pools:Pool[],night:boolean,portrait:boolean){
  const {amber,blue}=cache!
  for(const [x,y,w,d] of pools){
    const cold=night&&x===pools[2][0]
    const color=cold?blue:amber
    const brightness=cold ? .51 : night ? .76 : x<700&&!portrait ? .32 : .85
    const count=cold?118:78
    for(let i=0;i<count;i++){
      const u=seed(i*2+x),v=seed(i*3+y)
      const p=fract(v+t*(.056+u*.038))
      const ripple=sin(t*(3.5+v*3.8)+i*35+.4*sin(t*2+i))
      const xx=x+w*((u-.5)*(1+1.4*p)+.17*sin(p*26+t*.87)+.08*ripple)
      const power=sin(p*PI)**.55*clamp(ripple+.29)*brightness*(1-.66*Math.abs(u*2-1))
      if(power<.025)continue
      const len=(.05+.28*seed(i+2))*(.39+p)*w
      const yy=y+d*p*p
      blit(c,color,xx,yy,len*1.8,3+p*9,power*.64)
      c.globalAlpha=power
      c.fillStyle=cold?'#d0f6ff':'#ffefac'
      const l=len*(.62+.38*ripple)
      c.fillRect(xx-l*.5,yy,l*.58,.47+1.15*p)
      c.fillRect(xx+l*.19,yy+.75*ripple,l*.28,.41+.8*p)
    }
  }
}

function haze(c:Brush,t:number,portrait:boolean,night:boolean){
  const w=portrait?941:1672
  const y=night?(portrait?864:459):(portrait?377:244)
  const span=night?w:w*.58
  const {vapor}=cache!
  for(let i=0;i<11;i++){
    const p=fract(t*(.012+.011*seed(i))+i/11)
    const high=i%2===0
    const altitude=high?(night?175:105):0
    const h=high?225:night?76:116
    blit(c,vapor,span*p,y-altitude+h*.26*sin(t*.38+i*53),span*.54,h,
      sin(p*PI)*(.17+.065*sin(t*.52+i*12)))
  }
}

// The flock banks in front of the sun. Each bird alternates short wingbeats and glides.
function birds(c:Brush,t:number,portrait:boolean){
  const x=portrait?474:1087,y=portrait?233:199
  const span=portrait?508:672
  c.fillStyle='#261411'
  for(let i=0;i<8;i++){
    const p=fract(t/16+.21-i*.037)
    const distance=seed(i+25)
    const xx=x-span*p,yy=y-107*sin(PI*p)+distance*64+15*sin(t*.85+i)
    const scale=(.32+distance*.59)*(.7+.35*sin(PI*p))
    const flap=sin(t*(8+1.7*distance)+i*13)*clamp(1.6*sin(t*1.28+i*6.8)+.52)
    c.save()
    c.globalAlpha=.86*clamp(p*8)*clamp((1-p)*4)
    c.translate(xx,yy);c.rotate(.22*cos(p*PI)+.14*sin(i+t));c.scale(scale,scale)
    c.beginPath()
    c.moveTo(-6,1);c.lineTo(-2,-1)
    c.quadraticCurveTo(-6,-6-6*flap,-17,-5-12*flap)
    c.quadraticCurveTo(-7,-9-9*flap,0,-2)
    c.quadraticCurveTo(8,-9-8*flap,15,-3-11*flap)
    c.quadraticCurveTo(7,-5-6*flap,2,0)
    c.lineTo(6,3);c.lineTo(0,2);c.fill()
    c.restore()
  }
}

function sunlight(c:Brush,t:number,portrait:boolean){
  const {amber,star}=cache!
  const pulse=.5+.24*sin(t*1.87)+.21*sin(t*3.3)
  const [x,y]=portrait?[401,292]:[1018,218]
  blit(c,amber,x,y,563,540,.12+.19*pulse)
  const [ax,ay]=portrait?[767,568]:[1452,486]
  blit(c,amber,ax,ay,374,213,.025+.14*pulse)
  // A caustic sweeps from the guard down the cutting edge.
  const p=fract(t/5.8+.068)*2.68
  if(p>=1)return
  const [sx,sy,ex,ey]=portrait?[522,746,37,916]:[1095,769,669,941]
  const a=sin(PI*p)**2
  c.save()
  c.translate(sx+(ex-sx)*p,sy+(ey-sy)*p)
  c.rotate(Math.atan2(sy-ey,sx-ex))
  blit(c,amber,0,0,350,114,.66*a)
  blit(c,star,0,0,366,18,a)
  blit(c,star,0,0,7,102,a)
  blit(c,star,0,0,27,28,a)
  c.restore()
}

// Filaments are anchored to the brow and the crest. A travelling wave
// reaches the tips later and with more amplitude than it reaches the roots.
function wind(c:Brush,t:number,portrait:boolean){
  c.save()
  c.translate(portrait?500:1083,portrait?303:225)
  for(let i=0;i<10;i++){
    const phase=t*2.4+seed(i)*1.9
    const spread=seed(i+57)-.5
    const len=104+129*seed(i+11)
    const end=89+spread*64+25*sin(phase-3)+14*cos(phase*.66)
    const bend=46+spread*40+20*sin(phase-1)
    const width=1.1+seed(i+32)*2.8
    c.fillStyle=i%3===0?'#ab4314':'#270f0b'
    c.globalAlpha=.32+seed(i+12)*.38
    c.beginPath()
    c.moveTo(0,0)
    c.bezierCurveTo(-60,bend,-len*.72,end-64+sin(phase-2)*26,-len,end)
    c.bezierCurveTo(-len*.72,end-64+sin(phase-2)*26+width*.4,-60,bend+width,0,2)
    c.fill()
  }
  c.restore()
  c.save()
  c.translate(portrait?654:1324,portrait?108:40)
  for(let i=0;i<15;i++){
    const phase=t*2.2+i*.31
    const root=-23+seed(i+4)*32
    const tip=(portrait?34:147)+58*sin(phase-2)+24*sin(phase*1.64)
    const bend=(portrait?158:228)+63*sin(phase-1)
    const width=2+seed(i+5)*10
    c.fillStyle=['#ff6525','#9c160c','#510b07','#d93110'][i%4]
    c.globalAlpha=.14+seed(i)*.25
    c.beginPath()
    c.moveTo(0,root)
    c.bezierCurveTo(74,-123+root,163,bend,370,tip)
    c.bezierCurveTo(163,bend+width,74,-123+root+width,0,root)
    c.fill()
  }
  c.restore()
}

function sparks(c:Brush,t:number,portrait:boolean,night:boolean){
  const {amber}=cache!
  const w=portrait?941:1672,h=portrait?1672:941
  for(let i=0;i<(night?25:66);i++){
    const size=seed(i+88),side=i%2
    const p=fract(t*(.06+.14*size)+seed(i+222))
    const x=night?(side?w:0)+(side?-1:1)*w*(.025+.12*seed(i)+p*.13)
      :w*(seed(i+333)-.15+p*.32)
    const y=h*((night ? .54:portrait ? .46:.72)+.38*seed(i+15)-.59*p)
    const wind=sin(8*p+i*53)
    c.save()
    c.translate(x+32*wind,y+20*sin(i+p*13))
    c.rotate(-.63-.29*wind)
    const a=sin(p*PI)*(.76+.24*sin(5*t+i*12))*(night ? .64:1)
    const length=2+14*size**3
    blit(c,amber,0,0,length*3.4,10+6*size,a*.55)
    c.globalAlpha=a
    c.fillStyle=i%3?'#ff983e':'#fff7b4'
    c.fillRect(-length/2,-1,length,.85+size*1.65)
    c.restore()
  }
}

export function riverLight(c:Brush,time:number,portrait:boolean,night:boolean){
  cache??=textures()
  const i=portrait?1:0
  const t=time*(night ? .72:1)
  c.save()
  c.globalCompositeOperation='lighter'
  haze(c,t,portrait,night)
  fires(c,t,night?watchFires[i]:navalFires[i],night)
  reflections(c,t,night?nightPaths[i]:goldPaths[i],night,portrait)
  if(!night)sunlight(c,t,portrait)
  sparks(c,t,portrait,night)
  c.restore()
  if(!night){birds(c,t,portrait);wind(c,t,portrait)}
}
