import {chromium} from 'playwright-core'
import {execFileSync,spawn} from 'node:child_process'
import {readFileSync,mkdtempSync,rmSync,existsSync,readdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {connect} from 'node:net'
import {setTimeout as wait} from 'node:timers/promises'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
const port=Number(process.env.TEST_PORT||4438)
const folder=mkdtempSync(join(tmpdir(),'sgs-release-'))
const pkg=JSON.parse(readFileSync('package.json','utf8'))
const releaseName=pkg.name+'-'+pkg.version
const base='http://127.0.0.1:'+port,game=join(folder,releaseName)
const archive=resolve('release',releaseName+'.zip')
const errors=[]
let child,b
async function start(dir='var'){
 child=spawn(process.execPath,['server/main.ts','--lan'],{cwd:game,env:{...process.env,PORT:String(port),DATA_DIR:dir,PUBLIC_ROOT:'dist'},stdio:['ignore','pipe','inherit']})
 for(let i=0;i<80;i++){
  await wait(100)
  if(child.exitCode!==null)throw Error('服务启动失败')
  try{if((await (await fetch(base+'/healthz')).json()).ok)return}catch{}
 }
 throw Error('启动超时')
}
async function stop(){
 if(child&&child.exitCode===null){child.kill('SIGTERM');await once(child,'exit')}
}
try{
 execFileSync('unzip',['-q',archive,'-d',folder])
 assert.ok(existsSync(join(game,'启动游戏.command')))
 assert.ok(!existsSync(join(game,'var')))
 const packaged=file=>readFileSync(join(game,file),'utf8')
 assert.equal(JSON.parse(packaged('package.json')).license,'MIT')
 assert.equal(JSON.parse(packaged('package-lock.json')).packages[''].license,'MIT')
 for(const file of ['LICENSE','NOTICE.txt'])assert.equal(packaged(file),readFileSync(file,'utf8'))
 assert.equal(packaged('dist/LICENSE.txt'),packaged('LICENSE'))
 assert.equal(packaged('dist/NOTICE.txt'),packaged('NOTICE.txt'))
 assert.equal(packaged('dist/MaShanZheng-LICENSE.txt'),readFileSync('public/MaShanZheng-LICENSE.txt','utf8'))
 const notices=packaged('dist/THIRD-PARTY-LICENSES.txt')
 for(const name of ['@vue/runtime-dom','lucide-vue-next','qrcode','socket.io-client','engine.io-client','engine.io-parser','@socket.io/component-emitter']){
   const dir=join('node_modules',name)
   const file=readdirSync(dir).find(f=>/^license/i.test(f))
   const {version,license}=JSON.parse(readFileSync(join(dir,'package.json'),'utf8'))
   assert.ok(notices.includes(name+' '+version+' ('+license+')\n\n'+readFileSync(join(dir,file),'utf8').trim()),name)
 }
 await start()
 const addr=(await (await fetch(base+'/invite-base')).json()).address
 assert.ok(addr)
 const x=execFileSync(process.execPath,[resolve('test/online.mjs')],{env:{...process.env,QA_GAME_URL:base},timeout:140000})
 console.log(x.toString())
 b=await chromium.launch({channel:'chrome',args:['--no-proxy-server']})
 const home=await b.newContext({viewport:{width:375,height:740},isMobile:true,hasTouch:true})
 const page=async()=>{
   const p=await home.newPage()
   p.setDefaultTimeout(6000)
   p.on('pageerror',e=>errors.push(String(e)))
   await p.goto(base)
   return p
 }
 const p=await page()
 await p.evaluate(()=>document.fonts.ready)
 await p.screenshot({path:'var/guest8.jpg',quality:91})
 await p.getByRole('button',{name:'玩法说明'}).click()
 await p.getByText('开源许可与免责声明',{exact:true}).click()
 const links=p.getByRole('navigation',{name:'许可文件'}).getByRole('link')
 assert.equal(await links.count(),4)
 for(const link of await links.all()){
   const href=await link.getAttribute('href')
   const res=await fetch(base+href)
   assert.equal(res.status,200)
   assert.match(res.headers.get('content-type'),/^text\/plain/)
   assert.equal(await res.text(),packaged('dist'+href))
 }
 await p.getByRole('button',{name:'关闭',exact:true}).click()
 console.log('离线包和游戏内的 MIT、免责声明、字体与前端依赖许可核验通过')
 // Keep all seats human so no automatic move changes the hand between reads.
 await p.getByText('对局人数',{exact:true}).click()
 await p.locator('.counts').getByRole('button',{name:'2 人',exact:true}).click()
 await p.getByText('确定',{exact:true}).click()
 await p.getByText('创建房间',{exact:true}).click()
 await p.getByText('邀请好友',{exact:true}).click()
 const link=await p.locator('.link').textContent()
 assert.ok(link.startsWith(addr))
 await p.locator('.close').click()
 const friend=await b.newPage({viewport:{width:844,height:390},hasTouch:true})
 friend.setDefaultTimeout(7000)
 await friend.goto(link)
 await friend.getByText('进入房间',{exact:true}).click()
 await friend.getByText('准备开战',{exact:true}).click()
 await p.locator('.waiting .primary:enabled').click()
 await p.locator('.classicBoard').waitFor()
 const hand=await p.locator('.playCard').allTextContents()
 const id=await p.evaluate(async()=>(await (await fetch('/api/me',{headers:{'x-sgs-client':'1'}})).json()).player.id)
 await p.close()
 const p2=await page()
 await p2.locator('.historyKey').click()
 await p2.locator('.returnRoom').waitFor()
 assert.match(await p2.locator('.guestId').textContent(),new RegExp(id))
 await p2.screenshot({path:'var/rejoin8.jpg',quality:90})
 await p2.locator('.returnRoom button').click()
 await p2.locator('.classicBoard').waitFor()
 assert.deepEqual(await p2.locator('.playCard').allTextContents(),hand)
 const admin=await b.newPage({viewport:{width:1220,height:840}})
 admin.setDefaultTimeout(6400)
 await admin.goto(base+'/manage')
 await admin.getByText('2',{exact:true}).first().waitFor()
 await admin.locator('#search').fill(id)
 await admin.waitForFunction(()=>document.querySelector('#playerTable tbody')?.rows?.length===1||document.querySelectorAll('#playerTable tr').length===2)
 assert.match(await admin.locator('#playerTable').innerText(),new RegExp(id))
 await admin.locator('#search').fill('')
 await admin.waitForTimeout(500)
 await admin.screenshot({path:'var/admin8.jpg',quality:90})
 // A browser can leave a speculative connection open when the host restarts.
 const idle=connect(port,'127.0.0.1')
 idle.on('error',()=>{})
 await once(idle,'connect')
 const began=Date.now()
 const release=setTimeout(()=>idle.destroy(),6000)
 try{
   await stop()
   assert.equal(child.exitCode,0)
   assert(Date.now()-began<5000,'空闲连接阻塞服务退出')
 }finally{clearTimeout(release);idle.destroy()}
 await p2.locator('.toast').waitFor()
 await start()
 await p2.locator('.toast').waitFor({state:'hidden',timeout:11000})
 await friend.locator('.toast').waitFor({state:'hidden',timeout:11000})
 await p2.locator('.classicBoard').waitFor()
 await friend.locator('.classicBoard').waitFor()
 assert.deepEqual(await p2.locator('.playCard').allTextContents(),hand)
 console.log('邀请、关闭标签回座、服务重启、原手牌与管理页查询通过')
 await p2.locator('.back').click()
 await p2.getByRole('button',{name:'暂时离开',exact:true}).click()
 await p2.getByRole('button',{name:'继续对局',exact:true}).click()
 await p2.locator('.classicBoard').waitFor()
 assert.equal(await p2.evaluate(async()=>(await (await fetch('/api/me',{headers:{'x-sgs-client':'1'}})).json()).player.id),id)
 console.log('发布包主动暂离、首页回座和玩家身份核验通过')
 for(const tab of [friend,p2]){
   await tab.locator('.back').click()
   await tab.getByText('永久退出',{exact:true}).click()
   await tab.getByText('确认离开',{exact:true}).click()
   await tab.locator('.historyKey').click()
   await tab.locator('.resultRow').first().waitFor()
   assert.match(await tab.locator('.resultRow').first().innerText(),/提前离开/)
 }
 await admin.locator('#backup').click()
 await admin.waitForFunction(()=>document.querySelector('#note').textContent.includes('已校验'))
 const backups=join(game,'var','backups')
 const saved=join(backups,readdirSync(backups).find(name=>name.startsWith('sgs-')&&name.endsWith('.db')))
 const daily=join(backups,'daily')
 assert.equal(readdirSync(daily).filter(name=>name.endsWith('.db')).length,1)
 const auto=new DatabaseSync(join(daily,readdirSync(daily)[0]),{readOnly:true})
 assert.equal(auto.prepare('pragma quick_check').get().quick_check,'ok')
 auto.close()
 await b.close();b=null
 await stop()
 const run=()=>execFileSync(process.execPath,['server/admin.ts','restore',saved,'restored'],{cwd:game,stdio:'pipe'})
 run();assert.throws(run)
 await start('restored')
 const data=await (await fetch(base+'/manage/status',{headers:{'x-sgs-admin':'1'}})).json()
 assert.equal(data.counts.users,29)
 assert.equal(data.counts.completed,4)
 assert.equal(data.rooms.length,0)
 const db=new DatabaseSync(join(game,'restored','rooms.db'),{readOnly:true})
 assert.equal(db.prepare('pragma quick_check').get().quick_check,'ok')
 assert.equal(db.prepare('select count(*) as games from games').get().games,5)
 db.close()
 assert.deepEqual(errors,[])
 console.log('备份、恢复到空目录、防止误覆盖、恢复库启动与统计核验通过')
}finally{
 await b?.close()
 await stop()
 rmSync(folder,{recursive:true,force:true})
}
