// Always start with an empty throwaway DB. These checks change host policy.
import {chromium} from 'playwright-core'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const folder=mkdtempSync(join(tmpdir(),'sgs-browser-'))
const port=String(process.env.OPS_TEST_PORT||48887),base='http://127.0.0.1:'+port+'/'
const child=spawn(process.execPath,['server/main.ts'],{env:{...process.env,PORT:port,HOST:'127.0.0.1',DATA_DIR:folder,AUTO_BACKUP:'0'}})
let b
const errors=[]
async function page(width,height){
  const p=await b.newPage({viewport:{width,height},isMobile:width<600,hasTouch:true})
  p.setDefaultTimeout(6200)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('dialog',d=>{if(d.type()==='alert')errors.push(d.message());return d.accept()})
  await p.goto(base)
  return p
}
const click=(p,name)=>p.getByRole('button',{name,exact:true}).click()
const capture=async(p,name)=>{
  await p.evaluate(()=>document.fonts.ready)
  await p.waitForTimeout(300)
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&[...document.querySelectorAll('.modal,.panel,.tuning')].every(e=>e.clientWidth+1>=e.scrollWidth)))
  await p.screenshot({path:'var/check-'+name+'.jpg',quality:91})
}
try{
  await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('测试服务启动失败')})])
  b=await chromium.launch({channel:'chrome',args:['--no-proxy-server']})
  const admin=await page(1440,1000),h=await page(390,844),g=await page(320,640),w=await page(844,390)
  await admin.goto(base+'manage')
  await admin.locator('summary').first().click()
  await admin.locator('#choices input').first().check()
  await click(admin,'保存禁将')
  await admin.getByText('已保存，新房生效').waitFor()
  await click(h,'武将图鉴')
  await click(h,'管理收藏');await h.locator('.rosterBook button').first().click()
  await click(h,'完成收藏');await click(h,'★ 我的收藏 · 1')
  assert.equal(await h.locator('.rosterBook button').count(),1)
  await click(h,'关闭')
  await h.locator('.setup .poolEntry').click()
  await click(h,'混合场')
  await h.locator('.extraRules summary').click()
  await h.getByLabel('换将次数').selectOption({label:'2 次'})
  await h.getByLabel('候选保底').selectOption({label:'SP 武将'})
  await h.getByLabel('SP 武将权重').selectOption({label:'4 倍'})
  await capture(h,'pool')
  await click(h,'应用武将池')
  await click(h,'单人演练')
  await click(h,'换一批 · 余 2 次')
  await h.getByText('换一批 · 余 1 次').waitFor()
  await h.reload()
  await h.getByText('换一批 · 余 1 次').waitFor()
  assert(await h.locator('.heroOptions strong').filter({hasText:'SP'}).count()>=1)
  await h.locator('.back').click();await click(h,'确认离开')
  await h.locator('.setup .poolEntry').click()
  await h.locator('.extraRules summary').click()
  await h.getByLabel('选将方式').selectOption('all');await click(h,'应用武将池')
  await click(h,'单人演练');await h.locator('.draftSearch').fill('神赵云')
  await h.locator('.heroOptions button').first().click()
  await capture(h,'free')
  await h.locator('.back').click();await click(h,'确认离开')
  await click(h,'对局人数')
  assert.match(await h.locator('.pickSwitch').innerText(),/全池自选/)
  await click(h,'专家')
  await h.getByRole('switch',{name:'允许自选武将'}).click()
  await h.locator('summary').filter({hasText:'房间模板'}).click()
  await h.getByPlaceholder('模板名称').fill('五人随机')
  await click(h,'保存当前设置')
  assert.match(await h.locator('.presetLine button').first().innerText(),/全员随机/)
  await click(h,'简单')
  await h.locator('.presetLine button').filter({hasText:'五人随机'}).click()
  assert.equal(await h.locator('.levelChoice .chosen').innerText(),'专家')
  const key='isolated-test'
  await h.getByPlaceholder('4 至 32 个字符，仅本次开房使用').fill(key)
  await click(h,'确定');await click(h,'创建口令房')
  const code=await h.locator('.lobbycode strong').innerText()
  assert(!await h.evaluate(k=>JSON.stringify(localStorage).includes(k)||JSON.stringify(sessionStorage).includes(k),key))
  for(const p of [g,w]){
    await p.goto(base+'?room='+code)
    await p.getByPlaceholder('没有口令可留空').fill(key)
    await click(p,p===g?'进入房间':'只观战 · 不占座')
  }
  await w.locator('.spectate').waitFor()
  await click(h,'管理房间')
  await click(h,'转交房主')
  await click(g,'管理房间');await click(g,'关闭')
  await click(h,'准备开战')
  await g.getByRole('button',{name:/补入.*人机并开战/}).click()
  await w.locator('.spectate .acting').waitFor()
  assert.equal(await w.locator('.gallery article').count(),5)
  await w.setViewportSize({width:390,height:844})
  await capture(w,'watch')
  await click(admin,'刷新')
  await admin.locator('#roomTable button').waitFor()
  await admin.locator('summary').first().click()
  await capture(admin,'admin')
  await click(admin,'解散')
  await w.locator('.setup').waitFor()
  await g.locator('.setup').waitFor()
  await admin.locator('#anomalies tr').last().waitFor()
  assert.deepEqual(errors,[])
  console.log('收藏、保底与权重、换将续选、全池搜索、模板、专家档、口令房、转交、观战和主机管理通过')
}finally{
  await b?.close()
  if(child.exitCode==null){child.kill();await once(child,'exit')}
  rmSync(folder,{force:true,recursive:true})
}
