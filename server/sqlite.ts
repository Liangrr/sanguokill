// 线上运行时是 Node.js 20，既没有内置 node:sqlite，也无法加载原生 sqlite 绑定，
// 因此用 sql.js（WebAssembly 版 SQLite）提供同名的同步 DatabaseSync 接口，
// 保持 server/storage.ts 里的 SQL 与调用方式不变。
import initSqlJs from 'sql.js'
import wasm from 'sql.js/dist/sql-wasm.wasm'
import {existsSync,readFileSync,statSync,writeFileSync,renameSync,chmodSync} from 'node:fs'

const SQL=await initSqlJs({wasmBinary:wasm.buffer as ArrayBuffer})

export class DatabaseSync{
  private db:import('sql.js').Database
  private path:string
  private readOnly:boolean
  constructor(path:string,options:{readOnly?:boolean}={}){
    this.path=path
    this.readOnly=!!options.readOnly
    const file=path!==':memory:'&&existsSync(path)&&statSync(path).size>0
    this.db=new SQL.Database(file?new Uint8Array(readFileSync(path)):undefined)
    // 先落一个合法的空库文件，调用方随后 chmod 才不会因为文件不存在而失败。
    if(!this.readOnly&&path!==':memory:'&&!existsSync(path))this.flush()
  }
  private tx=0
  exec(sql:string){
    const head=sql.trim().slice(0,10).toUpperCase()
    this.db.exec(sql)
    if(head.startsWith('BEGIN'))this.tx++
    else if(head.startsWith('COMMIT')||head.startsWith('ROLLBACK')){this.tx=Math.max(0,this.tx-1);this.flush()}
    else this.flush()
  }
  prepare(sql:string){
    const self=this
    return {
      run(...params:unknown[]){
        const stmt=self.db.prepare(sql)
        try{
          stmt.bind(params as never)
          stmt.step()
          const changes=self.db.getRowsModified()
          self.flush()
          return {changes}
        }finally{stmt.free()}
      },
      get(...params:unknown[]):any{
        const stmt=self.db.prepare(sql)
        try{
          stmt.bind(params as never)
          return stmt.step()?stmt.getAsObject():undefined
        }finally{stmt.free()}
      },
      all(...params:unknown[]):any[]{
        const stmt=self.db.prepare(sql)
        const rows:any[]=[]
        try{
          stmt.bind(params as never)
          while(stmt.step())rows.push(stmt.getAsObject())
          return rows
        }finally{stmt.free()}
      },
    }
  }
  exportTo(dest:string){
    writeFileSync(dest,Buffer.from(this.db.export()))
    chmodSync(dest,0o600)
  }
  private flush(){
    if(this.tx>0||this.readOnly||this.path===':memory:')return
    const tmp=this.path+'.tmp'
    writeFileSync(tmp,Buffer.from(this.db.export()))
    renameSync(tmp,this.path)
    chmodSync(this.path,0o600)
  }
  close(){
    this.flush()
    this.db.close()
  }
}
