import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
const home=process.env.GAME_URL||'http://127.0.0.1:4173/'
const b=await chromium.launch({channel:'chrome',args:['--no-proxy-server']})
const errors=[]
try{
 const p=await b.newPage({viewport:{width:1100,height:680}})
 p.on('pageerror',e=>errors.push(String(e)))
 p.setDefaultTimeout(4200)
 await p.goto(home)
 await p.evaluate(()=>document.fonts.ready)
 assert.equal(await p.title(),'三国杀')
 assert.equal(await p.locator('h1').innerText(),'三国杀')
 await p.screenshot({path:'var/home7.jpg',quality:91})
 const select=p.locator('.previewBar select')
 for(const [label,n] of [['玩法说明',42],['武将图鉴',43]]){
   await p.getByText(label,{exact:true}).click()
   const entries=await select.locator('option:enabled').allTextContents()
   assert.equal(entries.length,n)
   for(const name of entries){
     await select.selectOption(name)
     await p.locator('.showFx').scrollIntoViewIfNeeded()
     await p.waitForFunction(()=>{const c=document.querySelector('.showFx canvas');return c&&c.width===440&&c.getContext('2d').getImageData(0,0,440,224).data.some(x=>x>0)})
     if(['雷杀','无懈可击','咆哮','万箭齐发'].includes(name)){
       await p.waitForTimeout(425)
       await p.locator('.showFx').screenshot({path:'var/fx-'+name+'.jpg',quality:94})
     }
   }
   await p.locator('.close').click()
   console.log(label,n,'项均有动效')
 }
 await p.getByText('玩法说明',{exact:true}).click()
 await p.locator('.previewHarvest').click()
 await p.locator('.harvest').waitFor()
 await p.locator('.grain').first().click()
 await p.locator('.harvest .cUse').click()
 await p.waitForFunction(()=>{const c=document.querySelector('.classicBoard canvas.cardFX');return c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v=>v)})
 await p.locator('.harvest').waitFor({state:'hidden',timeout:9500})
 await p.locator('.playCard[aria-label="万箭齐发"]').click()
 await p.locator('.orders .cUse').click()
 await p.waitForTimeout(380)
 await p.screenshot({path:'var/volley7.jpg',quality:94})
 await p.locator('.back').click()
 await p.getByText('确认离开').click()
 await p.getByText('单人演练').waitFor()
 await p.setViewportSize({width:375,height:720})
 await p.screenshot({path:'var/phone7.jpg',quality:90})
 assert.deepEqual(errors,[])
 console.log('演练入口、取牌飞入、实战出牌及退出通过')
}finally{await b.close()}
