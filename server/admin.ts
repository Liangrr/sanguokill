import {mkdirSync,existsSync,copyFileSync,chmodSync,constants} from 'node:fs'
import {DatabaseSync} from './database.ts'
import {resolve} from 'node:path'
import {backupDb} from './storage.ts'

const current=resolve(process.env.DATA_DIR||'var','rooms.db')
const [command,file,target]=process.argv.slice(2)
function open(path:string){
  const db=new DatabaseSync(path,{readOnly:true})
  if((db.prepare('PRAGMA quick_check').get() as {quick_check?:string}|undefined)?.quick_check!=='ok')throw Error('数据库完整性校验失败')
  if(!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='rooms'").get())throw Error('无法识别房间数据库')
  return db
}
if(command==='backup'){
  const db=open(current)
  try{console.log('备份完成',resolve(process.env.DATA_DIR||'var','backups',backupDb(db,current)))}finally{db.close()}
}else if(command==='restore'&&file&&target){
  // Only restore a standalone backup to a fresh directory. Never overwrite a live database.
  const dest=resolve(target,'rooms.db')
  if(['','-wal','-shm','-journal'].some(s=>existsSync(dest+s)))throw Error('目标已有数据库，请另选空目录')
  if(['-wal','-journal'].some(s=>existsSync(file+s)))throw Error('请选择完整备份文件')
  open(file).close()
  mkdirSync(resolve(target),{recursive:true,mode:0o700})
  copyFileSync(file,dest,constants.COPYFILE_EXCL)
  chmodSync(dest,0o600)
  open(dest).close()
  console.log('已恢复到',dest)
  console.log('停止旧服务后，将 DATA_DIR 设为新目录再启动。')
}else{
  console.log('备份    node server/admin.ts backup')
  console.log('恢复    node server/admin.ts restore <备份文件> <新目录>')
  process.exitCode=1
}
