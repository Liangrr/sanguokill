import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {pack,card,classicMove} from '../shared/classic.ts'
import {room,command} from '../shared/room.ts'
const home=process.env.GAME_URL||'http://127.0.0.1:4173/'
const b=await chromium.launch({channel:'chrome',args:['--no-proxy-server']})
const errors=[]
async function open(width,height,n){
 const page=await b.newPage({viewport:{width,height},hasTouch:true,isMobile:width<980})
 page.setDefaultTimeout(3800)
 page.on('pageerror',e=>errors.push(e.message))
 await page.goto(home)
 await page.evaluate(n=>localStorage.setItem('size',n),n)
 await page.goto(new URL('?demo=harvest',home).href)
 await page.locator('.harvest').waitFor()
 await page.evaluate(()=>document.fonts.ready)
 return page
}
async function shot(p,name){
 await p.waitForTimeout(550)
 await p.screenshot({path:'var/'+name+'.jpg',quality:91})
}
try{
 for(const [w,h,n] of [[1280,720,5],[844,390,8],[390,844,5],[320,640,12],[568,320,12],[1280,720,12],[390,844,2]]){
  const p=await open(w,h,n)
  const goods=p.locator('.grain')
  assert.equal(await goods.count(),n)
  assert.equal(await p.locator('.classicHand .playCard').count(),5)
  await p.waitForTimeout(600)
  assert.ok(await goods.evaluateAll(els=>els.every(el=>{
    const {x,y,width,height}=el.getBoundingClientRect()
    return x>=0&&x+width<=innerWidth&&y>=0&&
      el.contains(document.elementFromPoint(x+width/2,y+height/2))
  })))
  const confirm=p.locator('.harvest .cUse')
  assert.equal(await confirm.isDisabled(),true)
  const id=Number(await goods.nth(1).getAttribute('data-card'))
  await goods.first().tap()
  await goods.nth(1).tap()
  assert.equal(await p.locator('.grain.chosen').count(),1)
  assert.equal(await p.locator('.playCard').count(),5)
  if(n===5&&w===1280){
    const ids=await goods.evaluateAll(els=>els.map(el=>el.dataset.card))
    await p.reload()
    await p.locator('.grain').first().waitFor()
    assert.deepEqual(await goods.evaluateAll(els=>els.map(el=>el.dataset.card)),ids)
    await goods.nth(1).tap()
  }
  await shot(p,'grain'+w+'x'+n)
  await confirm.tap()
  assert.equal(await p.locator('.playCard').count(),6)
  assert.ok((await p.locator('.playCard').allTextContents()).some(x=>x.includes(card(id))))
  if(n>2){
    await p.locator('.grain.taken').waitFor()
    assert.equal(await p.locator('.grain:enabled').count(),0)
    if(w===1280&&n===5)await shot(p,'sharing')
  }else await p.locator('.harvest').waitFor({state:'hidden'})
  await p.close()
  console.log('五谷选牌、取牌和旁观',w,h,n)
 }
 const p=await b.newPage({viewport:{width:844,height:390},hasTouch:true})
 p.setDefaultTimeout(4000)
 await p.goto(home)
 const r=room('',5,'演练','classic',11)
 r.showcase=true
 command(r,0,{type:'start',key:1,id:'start'})
 const d=r.classic
 const counter=d.deck.splice(d.deck.findIndex(id=>card(id)==='无懈可击'),1)[0]
 d.ps[0].hand.push(counter)
 classicMove(d,0,{id:d.wait.opts.find(o=>o.label==='五谷丰登').id})
 await p.evaluate(r=>sessionStorage.setItem('training',JSON.stringify(r)),r)
 await p.reload()
 await p.locator('.harvest').waitFor()
 assert.equal(await p.locator('.grain:enabled').count(),0)
 await shot(p,'grainCounter')
 await p.locator('.cPass').click()
 await p.locator('.grain:enabled').first().waitFor()
 await p.locator('.grain').first().click()
 await p.locator('.harvest .cUse').click()
 await p.locator('.cPass').waitFor()
 await p.locator('.playCard[aria-label="无懈可击"]').click()
 await p.locator('.orders .cUse').click()
 await p.locator('.grain.taken').waitFor()
 assert.equal(await p.locator('.playCard').count(),6)
 await p.close()
 assert.deepEqual(errors,[])
 console.log('五谷无懈响应与恢复通过')
}finally{await b.close()}
