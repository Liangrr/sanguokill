import {chromium} from 'playwright-core'
import {room,command} from '../shared/room.ts'
import {pack,card,classicMove} from '../shared/classic.ts'
import assert from 'node:assert/strict'
const home=process.env.GAME_URL||'http://127.0.0.1:4173/'
const b=await chromium.launch({channel:'chrome',args:['--no-proxy-server']})
const errors=[]
const id=(name,k=0)=>pack.map((_,i)=>i).filter(i=>card(i)===name)[k]
function sample(){
  const r=room('',5,'江上客','classic',11)
  command(r,0,{type:'start',key:r.key,id:'start'})
  const d=r.classic
  d.ps.forEach((u,i)=>{
    u.hero=[11,9,14,17,8][i]
    u.hand=[]
  })
  d.ps[0].hand=['顺手牵羊','过河拆桥','铁索连环','火攻','杀','无懈可击'].map(n=>id(n))
  d.ps[1].hand=['桃','酒','闪','南蛮入侵'].map(n=>id(n))
  d.ps[1].gear=[id('青釭剑'),id('白银狮子')]
  d.ps[1].delay=[id('乐不思蜀'),id('闪电')]
  d.deck=pack.map((_,i)=>i).filter(i=>!d.ps.some(u=>[...u.hand,...u.gear,...u.delay].includes(i)))
  d.tasks.unshift(d.wait.job)
  classicMove(d,0,{id:'end'})
  return r
}
try{
 for(const [width,height] of [[1280,720],[390,844],[568,320],[320,568]]){
  const p=await b.newPage({viewport:{width,height},hasTouch:true})
  p.setDefaultTimeout(4400)
  p.on('pageerror',e=>errors.push(String(e)))
  const shot=async name=>{
    await p.evaluate(()=>document.fonts.ready)
    await p.waitForTimeout(280)
    await p.screenshot({path:'var/'+name+'-'+width+'.jpg',quality:94})
  }
  const saved=()=>p.evaluate(()=>JSON.parse(sessionStorage.getItem('training')).classic)
  const hand=n=>p.locator('.playCard[aria-label="'+n+'"]')
  const aimSelf=()=>p.getByRole('button',{name:'选择自己',exact:true}).click()
  const use=()=>p.locator('.orders .cUse').click()
  await p.goto(home)
  await p.evaluate(r=>sessionStorage.setItem('training',JSON.stringify(r)),sample())
  await p.reload()
  await hand('顺手牵羊').click()
  await use()
  await p.locator('.cSkipRound').waitFor()
  assert.match(await p.locator('.drawPile').innerText(),/^\d+$/)
  await shot('skip')
  await p.locator('.orders .cPass').click()
  const slots=(await saved()).wait.job.slots
  await p.reload()
  await p.locator('.takePanel').waitFor()
  assert.deepEqual((await saved()).wait.job.slots,slots)
  assert.equal(await p.locator('.takeChoice .hiddenFace').count(),4)
  assert.equal(await p.locator('.takeChoice .rice').count(),4)
  assert(await p.locator('.takeFoot .cUse').isDisabled())
  await p.getByRole('button',{name:'手牌 2'}).click()
  await shot('take')
  await p.getByRole('button',{name:'确认获得'}).click()
  assert((await saved()).ps[0].hand.includes(slots[1]))
  await hand('过河拆桥').click()
  await use()
  await p.locator('.cSkipRound').click()
  await p.getByRole('button',{name:/判定 .*乐不思蜀/}).click()
  await p.getByRole('button',{name:'确认弃置'}).click()
  assert.deepEqual((await saved()).ps[1].delay,[id('闪电')])
  await hand('铁索连环').click()
  await aimSelf()
  await p.getByRole('button',{name:'选择张飞',exact:true}).click()
  await shot('chain')
  await use()
  await p.locator('.counterMuted').waitFor()
  assert((await saved()).ps.slice(0,2).every(u=>u.linked))
  await p.reload()
  await hand('火攻').click()
  await aimSelf()
  await p.getByText(/传导至.*张飞/).first().waitFor()
  await shot('self')
  await use()
  await hand('杀').click()
  await use()
  await hand('杀').click()
  await use()
  const d=await saved()
  assert(d.ps.slice(0,2).every(u=>!u.linked&&u.hp===u.max-1))
  assert(d.ps[0].hand.includes(id('无懈可击')))
  console.log('手牌暗选、明拆判定、跳过、铁索与火攻自己',width,height)
  if(width===390){
    const setUp=async (who,hand,gear,shield=false)=>{
      const r=sample(),d=r.classic,u=d.ps[0]
      u.hero=who;u.hand=hand;u.gear=gear
      d.ps[1].gear=shield?[id('仁王盾')]:[id('青釭剑')]
      d.deck=pack.map((_,i)=>i).filter(i=>!d.ps.some(u=>[...u.hand,...u.gear,...u.delay].includes(i)))
      d.tasks.unshift(d.wait.job);classicMove(d,0,{id:'end'})
      await p.evaluate(room=>sessionStorage.setItem('training',JSON.stringify(room)),r)
      await p.reload()
    }
    const aim=()=>p.getByRole('button',{name:'选择张飞',exact:true}).click()
    await setUp(11,[id('借刀杀人')],[])
    await hand('借刀杀人').click();await aim();await aimSelf()
    assert.ok(await p.locator('.cUse').isEnabled())
    await aimSelf()
    assert.ok(await p.locator('.cUse').isDisabled())
    await p.getByText(/再选 张飞 能攻击的目标/).waitFor()
    await setUp(11,[id('闪')],[id('方天画戟')])
    await p.locator('.verbs button').filter({hasText:/^龙胆$/}).click()
    await p.locator('.cTip').filter({hasText:'1 至 3'}).waitFor()
    await aim()
    await p.locator('.cTip').filter({hasText:'目标 1/3'}).waitFor()
    await setUp(11,[id('杀'),id('杀',2)],[id('丈八蛇矛')],true)
    await p.locator('.verbs button').filter({hasText:'丈八蛇矛'}).click()
    await aim()
    await p.locator('.cTip').filter({hasText:'仁王盾抵挡'}).waitFor()
    console.log('借刀二次点击取消、方天多目标和双黑丈八预览通过')
    for(const mode of ['self','skip']){
      await p.evaluate(r=>sessionStorage.setItem('training',JSON.stringify(r)),sample())
      await p.reload()
      await p.locator('.menuKey').click()
      await p.getByLabel('无懈可击响应').selectOption(mode)
      await p.locator('.tableDialog .close').click()
      await p.reload()
      await hand('顺手牵羊').click();await use()
      await p.locator('.takePanel').waitFor()
      assert((await saved()).ps[0].hand.includes(id('无懈可击')))
      await p.evaluate(r=>sessionStorage.setItem('training',JSON.stringify(r)),sample())
      await p.reload()
      await hand('火攻').click();await aimSelf();await use()
      if(mode==='self')await p.locator('.cSkipRound').waitFor()
      else await p.waitForFunction(()=>JSON.parse(sessionStorage.getItem('training')).classic.wait.job.k!=='trick')
    }
    console.log('无懈偏好刷新保留、仅保护自己与自动跳过通过')
  }
  await p.close()
 }
 assert.deepEqual(errors,[])
}finally{await b.close()}
