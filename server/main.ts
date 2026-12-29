import {lan} from './lan.ts'
import {createServer} from 'node:http'
import type {IncomingMessage} from 'node:http'
import type {Socket} from 'node:net'
import {readFile,stat} from 'node:fs/promises'
import {gzip} from 'node:zlib'
import {promisify} from 'node:util'
import {mkdirSync,readFileSync,existsSync,renameSync,readdirSync,unlinkSync} from 'node:fs'
import {resolve,extname,sep} from 'node:path'
import {service,device,makeToken} from './service.ts'
const {version}=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'))
const root=resolve(process.env.PUBLIC_ROOT||'dist')
const share=process.argv.includes('--lan')
const port=Number(process.env.PORT||4173),host=share?'0.0.0.0':process.env.HOST||'127.0.0.1'
const types:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.woff':'font/woff','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon','.png':'image/png','.webmanifest':'application/manifest+json','.txt':'text/plain; charset=utf-8'}
const server=createServer()
const addresses=share?lan(server,port):()=>[]
const dataDir=resolve(process.env.DATA_DIR||'var')
mkdirSync(dataDir,{recursive:true,mode:0o700})
const path=resolve(dataDir,'rooms.db')
const vite=process.argv.includes('--dev')?await (await import('vite')).createServer({server:{middlewareMode:true,hmr:{server}}}):null
const startup=Date.now()
const compress=promisify(gzip)
const compressed=new Map<string,{tag:string,body:Promise<Buffer>}>()
function acceptsGzip(header=''){
  const tokens=header.toLowerCase().split(',').map(s=>s.trim().split(/\s*;\s*/))
  const item=tokens.find(([name])=>name==='gzip')??tokens.find(([name])=>name==='*')
  if(!item)return false
  const q=item.find(p=>/^q\s*=/.test(p))
  return !q||Number(q.split('=')[1])>0
}
function assetBody(file:string,tag:string){
  const hit=compressed.get(file)
  if(hit?.tag===tag)return hit.body
  // Share the in-flight compression when several seats join at once.
  const body=readFile(file).then(bytes=>compress(bytes))
  compressed.set(file,{tag,body})
  body.catch(()=>{if(compressed.get(file)?.body===body)compressed.delete(file)})
  return body
}
let lastBackup=0
function localAdmin(req:IncomingMessage){
  const h=req.headers
  return req.socket.remoteAddress==='127.0.0.1'&&req.socket.localAddress==='127.0.0.1'
    &&h.host==='127.0.0.1:'+port&&!h.forwarded&&!h['x-forwarded-for']&&!h['x-forwarded-host']
    &&(!h.origin||h.origin==='http://'+h.host)
    &&(!h['sec-fetch-site']||h['sec-fetch-site']==='same-origin'||h['sec-fetch-site']==='none')
}
server.on('request',async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Frame-Options','DENY')
  const json=(data:unknown,status=200)=>{
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))
  }
  const deny=()=>{res.writeHead(404);res.end('Not found')}
  try{
    const url=new URL(req.url||'/','http://localhost')
    const route=url.pathname
    if(route==='/healthz'){app.health();return json({ok:true,version})}
    if(route==='/invite-base'){
      const list=addresses()
      return json({address:list[0]||'',addresses:list})
    }
    if(route.startsWith('/api/report/')){
      const id=route.slice('/api/report/'.length),{key}=device(req)
      if(req.method!=='GET'||!key||req.headers['x-sgs-client']!=='1'||!/^[a-f0-9]{16}$/.test(id))return deny()
      const report=app.report(key,id)
      return report?json(report):deny()
    }
    if(route==='/api/me'){
      if(req.headers['x-sgs-client']!=='1'||(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host))return deny()
      const {key,name}=device(req)
      if(req.method==='POST'){
        const raw=key?'':makeToken()
        if(raw)res.setHeader('Set-Cookie',name+'='+raw+'; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict')
        return json({ok:true})
      }
      if(req.method!=='GET')return deny()
      return json({player:key?app.profile(key):null})
    }
    if(route==='/manage'||route.startsWith('/manage/')){
      if(!localAdmin(req))return deny()
      if(route==='/manage'&&req.method==='GET'){
        const html=await readFile(new URL('./manage.html',import.meta.url))
        res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        res.writeHead(200,{'Content-Type':types['.html']});res.end(html);return
      }
      if(req.headers['x-sgs-admin']!=='1')return deny()
      if(route==='/manage/status'&&req.method==='GET'){
        const page=Math.max(0,Math.min(100000,Math.trunc(Number(url.searchParams.get('page'))||0)))
        return json({...app.summary(url.searchParams.get('q')||'',page),addresses:addresses(),autoStatus,startup,path,version})
      }
      if((route==='/manage/bans'||route==='/manage/close')&&req.method==='POST'&&req.headers.origin==='http://'+req.headers.host){
        const args=url.searchParams
        try{
          if(route==='/manage/bans'){
            const raw=args.get('ids')
            if(raw===null||raw&&!/^\d+(,\d+)*$/.test(raw))return json({error:'禁将编号无效'},400)
            app.ban(raw?raw.split(',').map(Number):[],args.get('before')??'-')
          }else app.closeRoom(args.get('code')||'',Number(args.get('key')),Number(args.get('updated')),args.get('match')||undefined)
          return json({ok:true})
        }catch(e){return json({error:e instanceof Error&&!('code' in e)?e.message:'保存失败'},409)}
      }
      if(route==='/manage/backup'&&req.method==='POST'&&req.headers.origin==='http://'+req.headers.host){
        if(Date.now()-lastBackup<10000)return json({error:'刚完成备份，请稍后再试'},429)
        const name=app.backup();lastBackup=Date.now()
        return json({file:resolve(dataDir,'backups',name)})
      }
      return deny()
    }
    if(vite)return vite.middlewares(req,res)
    if(!['GET','HEAD'].includes(req.method??''))return deny()
    const name=decodeURIComponent(route)
    const file=resolve(root,'.'+(name==='/'?'/index.html':name))
    if(!file.startsWith(root+sep)||!types[extname(file)])return deny()
    const info=await stat(file,{bigint:true}).catch(()=>null)
    if(!info?.isFile())return deny()
    const bundled=name.startsWith('/assets/')
    const negotiable=bundled&&/\.(css|js)$/.test(file)
    const zipped=negotiable&&acceptsGzip(req.headers['accept-encoding'])
    if(negotiable)res.setHeader('Vary','Accept-Encoding')
    const tag='W/"'+info.size+'-'+info.mtimeNs+'-'+info.ctimeNs+'"'
    res.setHeader('ETag',tag)
    res.setHeader('Cache-Control',bundled?'public,max-age=31536000,immutable':'no-cache')
    if(req.headers['if-none-match']?.split(',').some(t=>t.trim()==='*'||t.trim().replace(/^W\//,'')===tag.slice(2))){
      res.writeHead(304);res.end();return
    }
    const data=zipped?await assetBody(file,tag):req.method==='HEAD'?null:await readFile(file)
    if(zipped)res.setHeader('Content-Encoding','gzip')
    res.writeHead(200,{'Content-Type':types[extname(file)],'Content-Length':data?.length??String(info.size)})
    res.end(req.method==='HEAD'?undefined:data)
  }catch{
    res.removeHeader('ETag')
    res.setHeader('Cache-Control','no-store')
    json({ok:false,error:'请求失败，请检查服务和数据目录'},503)
  }
})
// Account for pending browser preconnects as well as upgraded connections.
const clients=new Set<Socket>()
server.on('connection',socket=>{
  clients.add(socket)
  socket.once('close',()=>clients.delete(socket))
})
const app=service(server,path)
// Daily snapshots are isolated from manual backups. Rotate only files owned by this policy.
let autoStatus='等待首次联机存档'
function dailyBackup(){
  try{
    if(process.env.AUTO_BACKUP==='0'){autoStatus='已关闭';return}
    const date=new Date(),day=new Date(date.valueOf()-date.getTimezoneOffset()*60000).toISOString().slice(0,10)
    const dest=resolve(dataDir,'backups','daily')
    const name='auto-'+day+'.db',target=resolve(dest,name)
    if(!existsSync(target)){
      if(!app.summary('',0).counts.users)return
      mkdirSync(dest,{recursive:true,mode:0o700})
      const file=app.backup()
      renameSync(resolve(dataDir,'backups',file),target)
      const autos=readdirSync(dest).filter(n=>/^auto-\d{4}-\d\d-\d\d\.db$/.test(n)).sort().reverse()
      for(const old of autos.slice(7))unlinkSync(resolve(dest,old))
    }
    autoStatus='最近备份 '+day+' · 保留最近 7 份'
  }catch{autoStatus='自动备份失败，请检查磁盘或权限';console.warn(autoStatus)}
}
dailyBackup()
const dailyTimer=setInterval(dailyBackup,60*60*1000)
dailyTimer.unref()
server.listen(port,host,()=>console.log('三国杀  http://'+(share?'127.0.0.1':host)+':'+port,
  addresses().length?'同网手机访问 '+addresses().join(' '):'', '\n本机管理  http://127.0.0.1:'+port+'/manage'))
let stopping=false
async function shutdown(){
  if(stopping)return
  stopping=true
  clearInterval(dailyTimer)
  const drain=setTimeout(()=>{for(const socket of clients)socket.destroy()},2000)
  try{await app.close()}finally{clearTimeout(drain)}
  process.exit(0)
}
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,shutdown)
