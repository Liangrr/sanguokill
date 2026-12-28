import {cpSync,readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync,copyFileSync,renameSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {resolve,join} from 'node:path'

const root=process.cwd(),pkg=JSON.parse(readFileSync('package.json','utf8'))
const name=pkg.name+'-'+pkg.version,output=resolve(root,'release')
mkdirSync(output,{recursive:true})
const tmp=mkdtempSync(join(output,'stage-')),app=join(tmp,name)
mkdirSync(app)
try{
  for(const item of ['dist','server','shared','LICENSE','NOTICE.txt','启动游戏.command','管理游戏.command'])cpSync(item,join(app,item),{recursive:true})
  copyFileSync('tools/使用说明.txt',join(app,'使用说明.txt'))
  const lock=JSON.parse(readFileSync('package-lock.json','utf8'))
  const dependencies={'socket.io':lock.packages['node_modules/socket.io'].version}
  const manifest={name:pkg.name,version:pkg.version,license:pkg.license,type:'module',private:true,engines:pkg.engines,
    scripts:{start:pkg.scripts.start,lan:pkg.scripts.lan,backup:pkg.scripts.backup},dependencies}
  writeFileSync(join(app,'package.json'),JSON.stringify(manifest,null,2)+'\n')
  lock.packages['']={name:manifest.name,version:manifest.version,license:manifest.license,dependencies,engines:pkg.engines}
  writeFileSync(join(app,'package-lock.json'),JSON.stringify(lock))
  execFileSync('npm',['install','--offline','--ignore-scripts','--omit=dev','--no-audit','--no-fund'],{cwd:app,stdio:'inherit'})
  execFileSync('zip',['-qr',name+'.zip',name,'-x','*/.DS_Store'],{cwd:tmp})
  renameSync(join(tmp,name+'.zip'),join(output,name+'.zip'))
  console.log(join(output,name+'.zip'))
}finally{rmSync(tmp,{recursive:true,force:true})}
