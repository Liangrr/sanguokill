import {io} from 'socket.io-client'
import {autoClassic} from '../shared/classic.ts'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
const url=process.env.GAME_URL||'http://127.0.0.1:4173/'
const b=await chromium.launch({channel:'chrome',args:['--no-proxy-server']})
const errors=[]
async function open(width,height){
  const p=await b.newPage({viewport:{width,height},isMobile:true,hasTouch:true})
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(5400)
  await p.goto(url)
  return p
}
const button=(p,name)=>p.getByRole('button',{name,exact:true})
const click=(p,t)=>button(p,t).click()
const pickMode=p=>p.getByRole('switch',{name:'允许自选武将'})
async function setup(p,n,nation=false){
  await click(p,'对局人数')
  await click(p,n+' 人')
  if(nation)await p.locator('.ruleSwitch button').last().click()
  await click(p,'困难')
  await click(p,'确定')
}
async function invite(host,p){
  const code=await host.locator('.lobbycode strong').innerText()
  await p.goto(url+'?room='+code)
  await click(p,'进入房间')
  await p.locator('.waiting').waitFor()
}
async function exit(p){
  await p.locator('.back').click()
  await p.locator('.modal').waitFor()
  const permanent=p.getByRole('button',{name:'永久退出',exact:true})
  if(await permanent.count())await permanent.click()
  await click(p,'确认离开')
  await button(p,'单人演练').waitFor()
}
async function shot(p,name){
  await p.evaluate(()=>document.fonts.ready)
  await p.waitForTimeout(180)
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  await p.screenshot({path:'var/upgrade-'+name+'.jpg',quality:92})
}
try{
  const h=await open(390,844),p=await open(320,640)
  await shot(h,'home')
  const transfer=()=>h.evaluate(()=>performance.getEntriesByType('resource').reduce((s,r)=>s+r.transferSize,0))
  console.log('390 首屏资源字节',await transfer())
  await setup(h,12)
  await click(h,'单人演练')
  await h.locator('.heroOptions button').nth(4).waitFor()
  const five=await h.locator('.heroOptions strong').allTextContents()
  assert.equal(new Set(five).size,5)
  await h.reload()
  await h.locator('.heroOptions button').nth(4).waitFor()
  assert.deepEqual(await h.locator('.heroOptions strong').allTextContents(),five)
  const paintings=await h.locator('.heroOptions .painting').evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).backgroundImage))
  assert.ok(paintings.every(bg=>/warriors\.webp|qun-duo\.webp/.test(bg)))
  await shot(h,'lord')
  await h.locator('.heroOptions button').last().click()
  await h.locator('.commit button').click()
  await h.locator('.classicBoard').waitFor()
  assert.equal(await h.locator('.selfInfo .surname b').innerText(),five[4])
  await shot(h,'12')
  console.log('390 进入12人演练累计资源字节',await transfer())
  const a=h.locator('.playCard').first()
  const pos=await a.boundingBox()
  await h.mouse.move(pos.x+12,pos.y+15)
  await h.mouse.down()
  await h.waitForTimeout(630)
  await h.mouse.up()
  await h.locator('.heldCard').waitFor()
  await shot(h,'hold')
  await h.locator('.heldCard .close').click()
  assert.equal(await h.locator('.playCard.raised').count(),0)
  await h.locator('.menuKey').click()
  await click(h,'战斗音效 · 关')
  await button(h,'战斗音效 · 开').waitFor()
  await click(h,'战斗音效 · 开')
  await h.locator('.tableDialog .close').click()
  await exit(h)
  await setup(p,6,true)
  await click(p,'创建房间')
  await invite(p,h)
  await click(p,'管理房间')
  assert.equal(await pickMode(p).count(),0)
  await click(p,'关闭')
  await exit(h)
  assert.match(await h.locator('.classicSetup').innerText(),/身份局/)
  assert.match(await h.locator('.count').innerText(),/12/)
  await click(h,'单人演练')
  await h.locator('.commit button').click()
  await h.locator('.classicBoard').waitFor()
  await exit(h)
  await exit(p)
  await setup(h,2)
  await click(h,'对局人数')
  assert.equal(await pickMode(h).getAttribute('aria-checked'),'true')
  await pickMode(h).click()
  await click(h,'确定')
  await click(h,'创建房间')
  await invite(h,p)
  const checkRandom=async()=>{
    for(const tab of [h,p]){
      await tab.locator('.randomHeroes').waitFor()
      assert.equal(await tab.locator('.draft').count(),0)
      assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    }
  }
  await checkRandom()
  await shot(p,'random')
  assert.equal(await button(p,'管理房间').count(),0)
  const setPick=async on=>{
    await click(h,'管理房间')
    assert.equal(await pickMode(h).getAttribute('aria-checked'),String(!on))
    await pickMode(h).click()
    await h.locator('.modal').waitFor({state:'hidden'})
  }
  await setPick(true)
  await p.locator('.draft button').first().click()
  await p.locator('.draft .chosen').waitFor()
  await click(p,'准备开战')
  await button(h,'开始对局').waitFor()
  await setPick(false)
  await checkRandom()
  await button(p,'准备开战').waitFor()
  assert.ok(await button(h,'等待玩家准备').isDisabled())
  await p.reload()
  await checkRandom()
  await setPick(true)
  await p.locator('.draft').waitFor()
  assert.equal(await p.locator('.draft .chosen').count(),0)
  assert.equal(await p.locator('.draft button').count(),3)
  await h.locator('.draft button').first().click()
  const mine=(await h.locator('.draft .chosen span').innerText()).split('\n')[0]
  await p.locator('.draft button').first().click()
  const other=(await p.locator('.draft .chosen span').innerText()).split('\n')[0]
  assert.notEqual(mine,other)
  await shot(p,'draft')
  await click(h,'管理房间')
  await click(h,'普通')
  await click(h,'房间增加人数')
  await h.locator('.modal').waitFor({state:'hidden'})
  await click(h,'管理房间')
  await click(h,'房间减少人数')
  await h.locator('.modal').waitFor({state:'hidden'})
  await click(h,'管理房间')
  for(let j=0;j<2;j++)await h.locator('.manageSeat').nth(j).locator('button').first().click()
  await click(h,'互换座次')
  await p.locator('.roomlist>div').first().getByText('我',{exact:true}).waitFor()
  await p.reload()
  await p.locator('.draft .chosen').waitFor()
  await click(p,'准备开战')
  await click(h,'开始对局')
  await h.locator('.selfInfo .surname b').waitFor()
  assert.equal(await h.locator('.selfInfo .surname b').innerText(),mine)
  assert.equal(await p.locator('.selfInfo .surname b').innerText(),other)
  await p.context().setOffline(true)
  await p.locator('.toast').waitFor()
  await p.locator('.back').click()
  assert.ok(await button(p,'暂时离开').isDisabled())
  assert.ok(await button(p,'永久退出').isDisabled())
  await p.context().setOffline(false)
  await p.locator('.toast').waitFor({state:'hidden',timeout:10000})
  await click(p,'永久退出')
  await click(p,'确认离开')
  await button(p,'单人演练').waitFor()
  await exit(h)
  for(const tab of [h,p]){
    await tab.locator('.historyKey').click()
    await tab.locator('.resultRow').first().waitFor()
    assert.match(await tab.locator('.resultRow').first().innerText(),/提前离开/)
    await tab.locator('.close').click()
  }
  await click(h,'创建房间');await invite(h,p)
  await click(h,'管理房间')
  await click(h,'移出')
  await h.getByRole('button',{name:/确认移出/}).click()
  await button(p,'单人演练').waitFor()
  await exit(h)
  // Complete a game in a throwaway session and open its public report through the real UI.
  const origin=new URL(url).origin,cookies=await h.context().cookies(origin)
  const cookie=cookies.map(c=>c.name+'='+c.value).join('; ')
  const clients=[0,1].map(i=>{
    const client={socket:io(origin,{forceNew:true,reconnection:false,transports:['websocket'],extraHeaders:i?{origin}:{cookie,origin}})}
    client.socket.on('sync',s=>client.state=s)
    return client
  })
  try{
    const send=async(i,payload)=>{
      const r=await clients[i].socket.timeout(4500).emitWithAck('request',payload)
      if(r.error==='操作过快'){await h.waitForTimeout(1050);return send(i,payload)}
      assert.ok(r.ok,r.error)
      return r
    }
    const waitFor=async fn=>{
      for(let k=0;k<300;k++){if(fn())return;await h.waitForTimeout(8)}
      throw Error('状态同步超时')
    }
    const {code}=await send(0,{op:'create',name:'甲',size:2})
    await send(1,{op:'join',code,name:'乙'})
    let seq=0
    const play=async(i,type,action)=>{
      const key=clients[i].state.key
      await send(i,{op:'play',action:{id:'t'+seq++,type,key,action}})
      if(type!=='ready')await waitFor(()=>clients.every(c=>c.state?.key===key+1))
    }
    await play(1,'ready')
    await waitFor(()=>clients[0].state?.people[1]?.ready)
    await play(0,'start')
    while(clients[0].state.phase==='classic'){
      const i=clients[0].state.classic.actor
      assert(seq<6000)
      await play(i,'classic',autoClassic(clients[i].state.classic))
    }
    for(const i of [1,0])await send(i,{op:'leave'})
  }finally{for(const c of clients)c.socket.close()}
  await h.locator('.historyKey').click()
  await h.locator('.resultRow button').first().click()
  await h.locator('.matchScores').waitFor()
  assert.equal(await h.locator('.matchScores tbody tr').count(),2)
  await click(h,'回放')
  await button(h,'暂停').waitFor()
  await click(h,'切换回放速度')
  await click(h,'暂停')
  await click(h,'下一步')
  await click(h,'上一步')
  await click(h,'最新')
  await h.locator('.logSeats span').first().waitFor()
  await shot(h,'replay')
  await click(h,'返回战绩')
  await h.getByText('武将胜率',{exact:true}).click()
  await h.getByText('本服胜场榜 · 匿名',{exact:true}).click()
  await h.locator('.matchScores .mine').first().waitFor()
  assert.deepEqual(errors,[])
  console.log('长按、音效开关、国战退出、禁用自选与恢复、选将、管理、换座回座、断网退出、完赛战报回放和匿名排名通过')
}finally{await b.close()}
