// Run only the 100 focused checks, with isolated web assets and SQLite data.
import {build} from 'vite'
import {execFileSync,spawn} from 'node:child_process'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempSync,rmSync,readdirSync} from 'node:fs'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {setTimeout as delay} from 'node:timers/promises'

const dir=mkdtempSync(join(tmpdir(),'sanguokill-review-'))
const root=join(dir,'dist'),data=join(dir,'db')
let service
try{
  const files=readdirSync('test').filter(name=>/^review-.*\.test\.mjs$/.test(name)).map(name=>join('test',name))
  execFileSync(process.execPath,['--test','--test-reporter=spec',...files],{stdio:'inherit'})
  await build({build:{outDir:root,emptyOutDir:true},logLevel:'warn'})
  const probe=createServer()
  probe.listen(0,'127.0.0.1');await once(probe,'listening')
  const port=probe.address().port
  probe.close();await once(probe,'close')
  const url='http://127.0.0.1:'+port+'/'
  service=spawn(process.execPath,['server/main.ts'],{env:{...process.env,HOST:'127.0.0.1',PORT:String(port),PUBLIC_ROOT:root,DATA_DIR:data,AUTO_BACKUP:'0'}})
  for(let attempt=0;;attempt++){
    if(service.exitCode!==null||attempt>=80)throw Error('临时服务未启动')
    try{if((await fetch(url+'healthz')).ok)break}catch{}
    await delay(60)
  }
  execFileSync(process.execPath,['test/browser-recovery.mjs'],{stdio:'inherit',env:{...process.env,GAME_URL:url}})
}finally{
  if(service?.exitCode===null){service.kill('SIGTERM');await once(service,'exit')}
  rmSync(dir,{recursive:true,force:true})
}
