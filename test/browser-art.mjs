import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
const url = process.env.GAME_URL || 'http://127.0.0.1:4173/'
const browser = await chromium.launch({channel:'chrome',args:['--no-proxy-server']})
const errors = []
mkdirSync('var',{recursive:true})
try {
  const page = await browser.newPage({viewport:{width:1440,height:900},hasTouch:true})
  page.setDefaultTimeout(6500)
  page.on('pageerror',e=>errors.push(String(e)))
  page.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()])})
  await page.goto(url)
  const shot=async (name,selector)=>{
    const element=page.locator(selector)
    await element.waitFor()
    await element.evaluate(async el=>{
      const css=getComputedStyle(el).backgroundImage
      const image=new Image()
      image.src=css.match(/url\("([^"]+)"\)/)[1]
      await Promise.all([image.decode(),document.fonts.ready])
    })
    await page.waitForTimeout(180)
    await page.screenshot({path:'var/'+name+'.jpg',quality:94})
  }
  const icons = await page.evaluate(async()=>{
    const icons = [...document.querySelectorAll('link[rel*=icon]')].map(item=>item.href)
    const manifest=await (await fetch(document.querySelector('link[rel=manifest]').href)).json()
    for(const {src} of manifest.icons) icons.push(src)
    return Promise.all(icons.map(async href=>{
      const img=new Image()
      img.src=href
      await img.decode()
      return [href.split('/').pop(),img.naturalWidth,img.naturalHeight,(await fetch(href)).headers.get('content-type')]
    }))
  })
  console.log(icons)
  for(const [file,w,h,mime] of icons){
    assert.equal(w,h)
    assert(mime.startsWith('image/'))
    if(file.endsWith('.png'))assert.equal(w,Number(file.match(/[0-9]+/)[0]))
  }
  for (const [width,height] of [[1440,900],[1280,720],[1024,768],[768,1024],[390,844],[375,667],[320,568],[844,390],[667,375],[568,320],[2560,1080],[720,550],[812,375],[1366,768],[912,960]]) {
    await page.setViewportSize({width,height})
    await shot('chibi-'+width,'.scene')
    const data = await page.evaluate(()=>{
      const scene=document.querySelector('.scene')
      const button=document.querySelector('.primary.large')
      const rect=button.getBoundingClientRect()
      return {width:document.body.scrollWidth,height:document.body.scrollHeight,
        art:getComputedStyle(scene).backgroundImage.match(/([^/]+\.webp)/)[1],
        canClick:button.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))}
    })
    console.log(width,height,data)
    assert(data.width<=width && data.height<=height+1 && data.canClick)
    assert.equal(data.art,width<=height?'chibi-portrait.webp':'chibi.webp')
  }
  await page.emulateMedia({reducedMotion:'reduce'})
  assert.equal(await page.locator('.scene').evaluate(e=>e.getAnimations({subtree:true}).length),0)
  await page.setViewportSize({width:1280,height:720})
  await page.getByRole('button',{name:'单人演练'}).click()
  await page.locator('.commit button').click()
  await shot('river-1280','.warTable')
  assert.equal(await page.locator('.embers').count(),0)
  await page.setViewportSize({width:844,height:390})
  await shot('river-844','.warTable')
  await page.setViewportSize({width:390,height:844})
  await shot('river-390','.warTable')
  assert.deepEqual(errors,[])
}finally{await browser.close()}
