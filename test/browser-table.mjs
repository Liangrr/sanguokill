import {chromium} from 'playwright-core'
import {room,guest} from '../shared/room.ts'
import {pack,newClassic,classicMove} from '../shared/classic.ts'
import assert from 'node:assert/strict'
const home=process.env.GAME_URL||'http://127.0.0.1:4173/'
const b=await chromium.launch({channel:'chrome',args:['--no-proxy-server']})
const c=n=>pack.findIndex(p=>p.name===n)
// Fix the lineup before opening triggers. A random 袁术 could leave 妄尊 active
// and require a discard before the delayed trick even after replacing his hero.
const lineup=[11,15,4,12,2,3,6,21]
const r=room('',lineup.length,'江上客','classic',lineup[0])
r.phase='classic'
while(r.people.length<r.size)r.people.push(guest('军师 '+(r.people.length+1),true))
const d=r.classic=newClassic(r.size,r.practiceHero,false,145,false,lineup)
d.ps.forEach((u,i)=>{
  u.hand=i?[c('杀'),c('酒'),c('闪')]:[c('杀'),c('闪'),c('桃'),c('借刀杀人'),c('无懈可击')]
  u.hp=u.max=i?4:5
})
d.ps[1].gear=[c('青釭剑')];d.ps[2].gear=[c('白银狮子')];d.ps[1].delay=[c('乐不思蜀')]
d.ps[4].linked=true;d.ps[5].linked=true
d.ps[4].hp=1;d.ps[7].hp=2
d.deck.unshift(pack.findIndex(p=>p.suit==='♣'&&p.name==='杀'))
d.tasks.unshift(d.wait.job)
classicMove(d,0,{id:'end'})
const errors=[]
try{
 const p=await b.newPage({viewport:{width:1280,height:720},hasTouch:true})
 p.setDefaultTimeout(4000);p.on('pageerror',e=>errors.push(String(e)))
 await p.goto(home)
 await p.evaluate(r=>sessionStorage.setItem('training',JSON.stringify(r)),r)
 await p.reload()
 const shot=async name=>{
  await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(350)
  await p.screenshot({path:'var/'+name+'.jpg',quality:93})
 }
 await p.locator('.seatInfo').first().click()
 await p.locator('.guessing button').nth(1).click()
 assert.equal(await p.locator('.assumed').first().innerText(),'反')
 await p.getByRole('button',{name:'切换自动排序'}).click()
 await p.locator('.playCard[aria-label="借刀杀人"]').click()
 await p.locator('.eligible .seat').first().click()
 await p.locator('.eligible .seat').nth(1).click()
 await p.locator('.arrows').waitFor()
 assert.equal(await p.locator('.arrows>path').count(),2)
 await shot('table-borrow')
 await p.locator('.cancelPick').click()
 await p.locator('.cPass').click()
 await p.locator('.midVeil h2').filter({hasText:'乐不思蜀'}).waitFor()
 assert.match(await p.locator('.verdict').textContent(),/无懈可击/)
 await shot('table-pending')
 await p.reload()
 await p.locator('.midVeil').waitFor()
 await p.locator('.cPass').click()
 await p.locator('.judged').waitFor()
 assert.match(await p.locator('.verdict').textContent(),/跳过出牌阶段/)
 await shot('table-result')
 await p.locator('.menuKey').click()
 await p.getByText('快速动效',{exact:true}).click()
 await p.locator('.close').click()
 assert.equal(await p.locator('.classicBoard.fast').count(),1)
 assert.deepEqual(errors,[])
 console.log('隐私标记、排序、借刀双目标、延时判定及无懈回座通过')
}finally{await b.close()}
