// Run against an isolated local server as part of the browser suite.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync} from 'node:fs'
const home=process.env.GAME_URL||'http://127.0.0.1:4173/'
const browser=await chromium.launch({channel:'chrome',args:['--no-proxy-server']})
const errors=[]
mkdirSync('var',{recursive:true})
async function open(width,height){
  const p=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion:'reduce'})
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(4400)
  await p.goto(home)
  return p
}
const btn=(p,name)=>p.getByRole('button',{name,exact:true})
const click=(p,name)=>btn(p,name).click()
const chat=p=>click(p,'房间聊天')
const close=p=>click(p,'关闭聊天')
async function send(p,t){
  await p.getByLabel('聊天内容').fill(t)
  await click(p,'发送')
  await p.locator('.chatLog p').filter({hasText:t}).first().waitFor()
}
async function shot(p,name){
  await p.evaluate(()=>document.fonts.ready)
  await p.waitForTimeout(150)
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  if(await p.locator('.chatSheet').count()){
    const fits=await p.locator('.chatSheet').evaluate(e=>{
      const b=e.getBoundingClientRect()
      return b.right<=innerWidth+1&&b.bottom<=innerHeight+1&&e.scrollWidth<=e.clientWidth+1
    })
    assert.ok(fits)
  }
  await p.screenshot({path:'var/chat-'+name+'.jpg',quality:92})
}
try{
  const h=await open(390,844),g=await open(320,640)
  await click(h,'对局人数')
  await click(h,'2 人')
  await click(h,'确定')
  await click(h,'创建房间')
  await g.goto(home+'?room='+await h.locator('.lobbycode strong').innerText())
  await click(g,'进入房间')
  await g.locator('.waiting').waitFor()
  await shot(g,'lobby')
  await chat(h)
  await send(h,'准备好了吗？')
  await g.locator('.chatUnread').waitFor()
  assert.equal(await g.locator('.chatUnread').innerText(),'1')
  await chat(g)
  await g.locator('.chatLog p').filter({hasText:'准备好了吗？'}).waitFor()
  await send(g,'可以，开战吧！')
  await click(g,'快捷喊话')
  await shot(g,'quick')
  await click(g,'诸位，且听我一言！')
  await h.locator('.chatLog p').filter({hasText:'诸位，且听我一言！'}).waitFor()
  await click(h,'表情')
  await click(h,'👍')
  await g.locator('.chatLog p').filter({hasText:'👍'}).waitFor()
  await shot(h,'messages')
  await click(h,'成员与屏蔽')
  await click(h,'屏蔽')
  await close(h)
  await send(g,'这条会被屏蔽')
  await h.reload()
  await chat(h)
  assert.equal(await h.locator('.chatLog article:not(.mine)').count(),0)
  await click(h,'成员与屏蔽')
  await click(h,'取消屏蔽')
  await click(h,'返回聊天')
  await h.locator('.chatLog p').filter({hasText:'这条会被屏蔽'}).waitFor()
  await close(h)
  await close(g)
  assert.equal(await g.locator('.chatUnread').count(),0)
  await click(g,'准备开战')
  await h.locator('.waiting .primary:enabled').click()
  await h.locator('.classicBoard').waitFor()
  await g.locator('.classicBoard').waitFor()
  await g.setViewportSize({width:568,height:320})
  await shot(g,'landscape')
  await chat(g)
  await click(g,'表情')
  await shot(g,'emoji')
  await close(g)
  await chat(h)
  await send(h,'来战！')
  await g.locator('.chatBubble').filter({hasText:'来战！'}).waitFor()
  await shot(g,'bubble')
  await g.locator('.chatBubble').waitFor({state:'detached'})
  await close(h)
  await chat(g)
  await g.locator('.chatLog p').filter({hasText:'来战！'}).waitFor()
  await close(g)
  for(const p of [h,g]){
    await p.locator('.sideKeys .back').click()
    await click(p,'确认离开')
  }
  await btn(g,'单人演练').waitFor()
  await click(g,'对局人数')
  await click(g,'2 人')
  await click(g,'确定')
  await click(g,'单人演练')
  await g.locator('.classicBoard').waitFor()
  assert.equal(await g.locator('.chatButton').count(),0)
  assert.deepEqual(errors,[])
  console.log('双端房间聊天、快捷喊话、表情、未读、屏蔽与刷新、三秒气泡、横竖屏及单人隐藏通过')
}finally{await browser.close()}
