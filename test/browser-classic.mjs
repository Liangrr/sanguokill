import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
const b=await chromium.launch({channel:'chrome',args:['--no-proxy-server']})
const url=process.env.GAME_URL||'http://127.0.0.1:4173'
const errors=[]
const text=(p,t)=>p.getByText(t,{exact:true}).first()
async function page(width,height,n){
 const p=await b.newPage({viewport:{width,height},isMobile:width<680,hasTouch:width<680})
 p.setDefaultTimeout(5000);p.on('pageerror',e=>errors.push(e.message))
 await p.goto(url)
 assert.equal(await p.locator('h1').innerText(),'三国杀')
 await text(p,'对局人数').click()
 await p.locator('.counts').getByRole('button',{name:n+' 人',exact:true}).click()
 await text(p,'确定').click()
 return p
}
async function exit(p){
 await p.locator('.back').click()
 await p.locator('.modal').waitFor()
 const permanent=p.getByRole('button',{name:'永久退出',exact:true})
 if(await permanent.count())await permanent.click()
 await text(p,'确认离开').click()
 await text(p,'单人演练').waitFor()
}
async function fits(p){
 await p.evaluate(()=>document.fonts.ready)
 const info=await p.evaluate(()=>({w:document.documentElement.scrollWidth,h:document.documentElement.scrollHeight,width:innerWidth,height:innerHeight}))
 assert.ok(info.w<=info.width+1,JSON.stringify(info))
}
try{
 const first=await page(390,844,5)
 await text(first,'玩法说明').click()
 assert.equal(await first.locator('.cardBook section').count(),42)
 await first.locator('.bookSearch').fill('无懈可击')
 assert.ok(await first.locator('.cardBook section').count()>=1)
 await first.locator('.close').click()
 await text(first,'武将图鉴').click()
 assert.equal(await first.locator('.rosterBook button').count(),27)
 await first.locator('.bookSearch').fill('咆哮')
 await first.locator('.rosterBook button').click()
 await text(first,'单人演练').click()
 await first.locator('.selfInfo').filter({hasText:'张飞'}).waitFor()
 await exit(first)
 for(const [name,skill,hp] of [['华雄','耀武',7],['袁术','同疾',5]]){
  await first.locator('.classicSetup button').first().click()
  await first.locator('.bookSearch').fill(skill)
  const chosen=first.locator('.rosterBook button')
  assert.equal(await chosen.locator('b').first().innerText(),name)
  assert.match(await chosen.locator('.generalFace').evaluate(el=>getComputedStyle(el).backgroundImage),/qun-duo\.webp/)
  await chosen.click()
  await first.reload()
  await text(first,'单人演练').click()
  const mine=first.locator('.selfInfo')
  assert.equal(await mine.locator('.surname b').innerText(),name)
  assert.equal(await mine.locator('.hpJade i').count(),hp)
  assert.match(await mine.locator('.heroArt').evaluate(el=>getComputedStyle(el).backgroundImage),/qun-duo\.webp/)
  if(name==='袁术'){
    await first.reload()
    await text(first,'发动妄尊').click()
    await first.locator('.playCard').nth(6).waitFor()
    assert.match(await first.locator('.handLimit').innerText(),/7\s*\/\s*4/)
  }
  await fits(first)
  await exit(first)
 }
 await first.close()
 for(const [width,height,n] of [[320,640,12],[375,720,8],[390,844,5],[1366,800,4],[390,844,2],[375,750,3]]){
  const p=await page(width,height,n)
  if(n>=4){
    await p.locator('.classicSetup button').first().click()
    await p.locator('.bookSearch').fill('赵云')
    await p.locator('.rosterBook button').click()
  }
  await text(p,'单人演练').click()
  await p.locator('.classicHand').waitFor()
  assert.equal(await p.locator('.seat').count(),n-1)
  assert.deepEqual(await p.locator('.playCard strong').allTextContents(),['杀','闪','无中生有','无懈可击','借刀杀人','诸葛连弩'])
  await p.locator('.verbs button').filter({hasText:'龙胆'}).click()
  await p.locator('.eligible .seat').first().click()
  assert.equal(await p.locator('.cUse').isEnabled(),true)
  await p.locator('.playCard[aria-label="杀"]').click()
  await p.locator('.eligible .seat').first().click()
  await fits(p)
  assert.equal(await p.locator('.cUse').innerText(),'打出杀')
  await p.locator('.playCard[aria-label="无中生有"]').click()
  await p.locator('.cUse').click()
  await text(p,'本次跳过').waitFor()
  await p.reload()
  await text(p,'本次跳过').click()
  await p.locator('.cReport').click()
  await p.locator('.event').filter({hasText:'无中生有'}).first().waitFor()
  await p.locator('.close').click()
  await exit(p)
  console.log('手册局演练出牌、响应与刷新',n,width,height)
  await p.close()
 }
 const nation=await page(390,844,6)
 await text(nation,'对局人数').click()
 await nation.locator('.ruleSwitch button').last().click()
 await text(nation,'确定').click()
 await text(nation,'单人演练').click()
 await nation.locator('.selfInfo').filter({hasText:'赵云 ·'}).waitFor()
 await fits(nation);await exit(nation);await nation.close()
 const host=await page(1280,800,5),guest=await page(375,750,5)
 await text(host,'创建房间').click()
 await text(host,'邀请好友').click()
 const invitation=await host.locator('.link').innerText()
 await host.locator('.close').click()
 await guest.goto(invitation)
 await text(guest,'进入房间').click()
 for(const p of [host,guest])assert.equal(await p.locator('.draft button').count(),0)
 await text(guest,'准备开战').click()
 await host.locator('.waiting .primary:enabled').click()
 for(const p of [host,guest])await p.locator('.muster').waitFor()
 const clients=[host,guest]
 const humanLord=await Promise.all(clients.map(p=>p.locator('.roleSeal').innerText()))
 const lord=clients[humanLord.indexOf('主公')]
 if(lord){
   assert.equal(await lord.locator('.heroOptions button').count(),5)
   assert.equal(await clients.find(p=>p!==lord).locator('.heroOptions button').count(),0)
   await lord.locator('.heroOptions button').last().click()
   await lord.locator('.commit button').click()
 }
 for(const p of clients.filter(p=>p!==lord)){
   await p.locator('.heroOptions.three').waitFor()
   assert.equal(await p.locator('.heroOptions button').count(),3)
   const before=await p.locator('.heroOptions strong').allTextContents()
   await p.reload()
   await p.locator('.heroOptions.three').waitFor()
   assert.deepEqual(await p.locator('.heroOptions strong').allTextContents(),before)
   await p.locator('.commit button').click()
 }
 for(const p of [host,guest]){await p.locator('.classicBoard').waitFor();await fits(p)}
 const mine=await guest.locator('.selfInfo .surname b').innerText()
 await guest.reload()
 await guest.locator('.selfInfo').waitFor()
 assert.equal(await guest.locator('.selfInfo .surname b').innerText(),mine)
 await exit(guest);await exit(host)
 assert.deepEqual(errors,[])
 console.log('武将图鉴、牌库检索、国战、联机双端邀请与回座通过')
}finally{await b.close()}
