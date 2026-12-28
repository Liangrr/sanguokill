import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
const url=process.env.GAME_URL||'http://127.0.0.1:4173/'
const browser=await chromium.launch({channel:'chrome',args:['--no-proxy-server']})
try {
  const p=await browser.newPage({hasTouch:true,viewport:{width:1280,height:720},reducedMotion:'no-preference'})
  p.setDefaultTimeout(6000)
  const errors=[]
  p.on('pageerror',e=>errors.push(String(e)))
  await p.addInitScript(()=>{
    window.drawCount=0
    const clear=CanvasRenderingContext2D.prototype.clearRect
    CanvasRenderingContext2D.prototype.clearRect=function(...args){
      if(this.canvas.classList.contains('liveBackground'))window.drawCount++
      return clear.apply(this,args)
    }
  })
  await p.goto(url)
  const canvas=p.locator('canvas.liveBackground')
  async function moving(label){
    await canvas.waitFor()
    assert.equal(await canvas.count(),1)
    await p.waitForTimeout(200)
    const result=await canvas.evaluate(async el=>{
      const ctx=el.getContext('2d'),{width:w,height:h}=el
      const start=window.drawCount
      const read=()=>ctx.getImageData(0,0,w,h).data
      const prev=read()
      await new Promise(done=>setTimeout(done,550))
      const now=read()
      let changed=0
      for(let i=3;i<prev.length;i+=4)if(Math.abs(prev[i]-now[i])>4)changed++
      return [window.drawCount-start,changed/(w*h),w*h,getComputedStyle(el).pointerEvents]
    })
    assert(result[0]>1&&result[1]>.003,label+' should animate')
    assert(result[2]<1130000&&result[3]==='none')
    console.log(label,'绘制帧数',result[0],'变化像素比例',(result[1]*100).toFixed(1)+'%')
  }
  const toggle=async on=>{
    await p.getByRole("button",{name:on?"开启动态背景":"关闭动态背景"}).click()
    await canvas.waitFor({state:on?'visible':'detached'})
  }
  await moving('首页')
  await p.setViewportSize({width:390,height:844})
  await moving('竖屏')
  await toggle(false)
  await p.reload()
  await p.locator('.motionKey').waitFor()
  assert.equal(await canvas.count(),0)
  await toggle(true)
  await p.emulateMedia({reducedMotion:'reduce'})
  await canvas.waitFor({state:'detached'})
  await p.emulateMedia({reducedMotion:'no-preference'})
  await canvas.waitFor()
  const freeze=await p.evaluate(async()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true})
    document.dispatchEvent(new Event('visibilitychange'))
    const start=window.drawCount
    await new Promise(done=>setTimeout(done,360))
    const paused=window.drawCount===start
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
    return paused
  })
  assert(freeze)
  await moving('切回前台')
  await p.getByRole('button',{name:'单人演练'}).click()
  await p.locator('.commit button').click()
  await p.locator('.warTable canvas').waitFor()
  await moving('牌桌竖屏')
  await p.setViewportSize({width:844,height:390})
  await moving('牌桌横屏')
  await p.locator('.menuKey').click()
  await toggle(false)
  assert.equal(await p.locator('.cardFX').count(),1)
  await toggle(true)
  await p.locator('.tableDialog .close').click()
  await moving('对局内重新开启')
  assert.deepEqual(errors,[])
} finally {await browser.close()}
