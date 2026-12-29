// H5 storage can be denied by an embedded browser, full, or stale after upgrades.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
const base=process.env.GAME_URL
if(!base)throw Error('请使用独立测试服务 GAME_URL')
const browser=await chromium.launch({channel:'chrome',args:['--no-proxy-server']})
const cases=[
  ['21 本地存储禁用仍能打开首页','localBlocked'],
  ['22 会话存储禁用仍能开始演练','sessionBlocked'],
  ['23 本地存储配额耗尽仍可修改人数','quota'],
  ['24 会话存储写满仍可正常演练','sessionQuota'],
  ['25 非整数人数回退至有效人数','fraction'],
  ['26 无效联机凭据不会阻塞首页','auth'],
  ['27 包含无效席位的演练存档可退出并重开','training'],
  ['28 不可见昵称不会沿用','name'],
  ['29 残缺武将池恢复为标准场','roster'],
  ['30 错误模板字段不会阻止设置页打开','template']
]
let failed=0
try{
 for(const [title,mode] of cases){
  const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
  p.setDefaultTimeout(2400)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  try{
   await p.addInitScript(m=>{
    localStorage.size='2'
    if(m==='localBlocked'||m==='sessionBlocked'){
      Object.defineProperty(window,m==='localBlocked'?'localStorage':'sessionStorage',{get(){throw new DOMException('denied','SecurityError')}})
    }
    if(m==='quota'||m==='sessionQuota'){
      const original=Storage.prototype.setItem
      Storage.prototype.setItem=function(k,v){
        if(this===(m==='quota'?localStorage:sessionStorage))throw new DOMException('full','QuotaExceededError')
        original.call(this,k,v)
      }
    }
    if(m==='fraction')localStorage.size='3.5'
    if(m==='auth')sessionStorage.auth='{"code":7,"token":[]}'
    if(m==='training')sessionStorage.training='{"variant":"classic","phase":"classic","people":[{}],"code":"","size":2}'
    if(m==='name')localStorage.sailor='\u200b'
    if(m==='roster')localStorage.heroPool='{"active":[0]}'
    if(m==='template')localStorage.battlePresets='[null,{"n":5}]'
   },mode)
   await p.goto(base)
   const play=p.locator('.primary.large')
   await play.waitFor()
   assert.ok(await play.isEnabled())
   if(mode==='localBlocked'){
     await p.locator('.count').click()
     await p.locator('.counts button').first().click()
     await p.locator('.close').click()
   }
   if(mode==='fraction')assert.match(await p.locator('.count').innerText(),/^\d+\s*人/)
   if(mode==='name')assert.ok((await p.locator('.profile').innerText()).replace(/\u200b/g,'').trim())
   if(mode==='quota'){await p.locator('.step button').last().click();assert.match(await p.locator('.count').innerText(),/3/)}
   if(mode==='roster')assert.match(await p.locator('.poolEntry').innerText(),/标准/)
   if(mode==='template'){await p.locator('.count').click();assert.match(await p.locator('.extraRules').first().innerText(),/房间模板 · 0/)}
   if(['training','sessionQuota','sessionBlocked','localBlocked'].includes(mode)){
     await play.click();await p.locator('.classicBoard').waitFor()
     await p.locator('.playCard').first().waitFor()
   }
   assert.deepEqual(errors,[])
   console.log('✔',title)
  }catch(e){failed++;console.log('✖',title,errors[0]||e.message.slice(0,92))}
  finally{await p.close()}
 }
}finally{await browser.close()}
assert.equal(failed,0)
