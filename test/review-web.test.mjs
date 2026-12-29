import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'

const root=mkdtempSync(join(tmpdir(),'game-http-')),assets=join(root,'assets')
const code='console.log(123)\n'.repeat(500)
let host,child
const request=(path,headers={},method='GET')=>fetch(host+path,{method,headers})
before(async()=>{
  mkdirSync(assets);writeFileSync(join(assets,'game.js'),code)
  writeFileSync(join(root,'index.html'),'home')
  writeFileSync(join(root,'cards.webp'),'picture')
  const probe=createServer()
  probe.listen(0,'127.0.0.1');await once(probe,'listening')
  const port=probe.address().port
  probe.close();await once(probe,'close')
  host='http://127.0.0.1:'+port
  child=spawn(process.execPath,['server/main.ts'],{env:{...process.env,HOST:'127.0.0.1',PORT:String(port),AUTO_BACKUP:'0',DATA_DIR:join(root,'db'),PUBLIC_ROOT:root}})
  for(let i=0;i<80;i++){
    if(child.exitCode!==null)throw Error('测试服务退出')
    try{if((await request('/healthz')).ok)return}catch{}
    await wait(50)
  }
  throw Error('测试服务未启动')
})
after(async()=>{
  if(child?.exitCode===null){child.kill('SIGTERM');await once(child,'exit')}
  rmSync(root,{recursive:true,force:true})
})
test('81 首页返回可用于下一次访问的缓存标记',async()=>{
  const r=await request('/')
  assert.equal(r.headers.get('cache-control'),'no-cache')
  assert.ok(r.headers.get('etag'))
})
test('82 武将大图不变时重复加载不再发送图片',async()=>{
  const r=await request('/cards.webp')
  const copy=await request('/cards.webp',{'If-None-Match':r.headers.get('etag')})
  assert.equal(copy.status,304);assert.equal((await copy.arrayBuffer()).byteLength,0)
})
test('83 改动图片后用旧缓存标记会返回新版',async()=>{
  const original=await request('/cards.webp')
  writeFileSync(join(root,'cards.webp'),'picture version 2')
  const next=await request('/cards.webp',{'If-None-Match':original.headers.get('etag')})
  assert.equal(next.status,200)
  assert.notEqual(original.headers.get('etag'),next.headers.get('etag'))
  assert.equal(await next.text(),'picture version 2')
})
test('84 HEAD 的文件长度与普通请求一致且无正文',async()=>{
  const r=await request('/',{},'HEAD')
  assert.equal(r.headers.get('content-length'),'4');assert.equal(await r.text(),'')
})
test('85 客户端禁用 gzip 时不返回压缩包',async()=>{
  const r=await request('/assets/game.js',{'Accept-Encoding':'gzip;q=0, identity'})
  assert.equal(r.headers.get('content-encoding'),null)
  assert.equal(await r.text(),code)
})
test('86 压缩协商识别大小写和权重，解压后内容一致',async()=>{
  const r=await request('/assets/game.js',{'Accept-Encoding':'GZIP; q=0.8'})
  assert.equal(r.headers.get('content-encoding'),'gzip')
  assert.equal(r.headers.get('vary'),'Accept-Encoding')
  assert.equal(await r.text(),code)
})
test('87 压缩资源二次协商与首次响应保持一致',async()=>{
  const h={'Accept-Encoding':'gzip'},r=await request('/assets/game.js',h)
  const next=await request('/assets/game.js',{...h,'If-None-Match':'"unrelated", '+r.headers.get('etag')})
  assert.equal(next.status,304);assert.equal(next.headers.get('vary'),'Accept-Encoding')
})
test('88 相同资源路径更新后压缩缓存同步失效',async()=>{
  const h={'Accept-Encoding':'gzip'}
  await (await request('/assets/game.js',h)).text()
  writeFileSync(join(assets,'game.js'),'replacement')
  const r=await request('/assets/game.js',h)
  assert.equal((await r.text()).slice(0,11),'replacement')
})
test('89 玩家信息和管理数据一律不可复用静态缓存',async()=>{
  for(const route of ['/api/me','/manage/status','/healthz']){
    const r=await request(route,{'x-sgs-admin':'1','x-sgs-client':'1','If-None-Match':'*'})
    assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store')
    assert.equal(r.headers.get('etag'),null)
  }
})
test('90 不存在的静态资源不能缓存成有效响应',async()=>{
  const r=await request('/missing.webp',{'If-None-Match':'*'})
  assert.equal(r.status,404);assert.equal(r.headers.get('cache-control'),'no-store')
})
