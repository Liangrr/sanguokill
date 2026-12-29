import {closeSync,copyFileSync,existsSync,openSync,readFileSync,readSync,renameSync,chmodSync,mkdirSync} from 'node:fs'
import {randomBytes,createHash} from 'node:crypto'
import {dirname,join} from 'node:path'
import {DatabaseSync} from './database.ts'
import type {Room} from '../shared/room.ts'
import {officers as heroes} from '../shared/book.ts'

export type RecordRoom={
  password?:{salt:string,hash:string},r:Room,keys:string[],updated:number,hashed?:boolean,
  players?:(string|null)[],gameId?:string
}
type Registration={seat:number,digest:string,name:string,avatar:number}
const uid=()=>randomBytes(8).toString('hex')
export const digest=(secret:string)=>createHash('sha256').update(secret).digest('hex')
export function protect(rec:RecordRoom){
  if(!rec.hashed){rec.keys=rec.keys.map(t=>t?digest(t):'');rec.hashed=true}
  rec.players??=rec.keys.map(()=>null)
}

function schema(db:DatabaseSync){
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS config(name TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY, payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS players(
      id TEXT PRIMARY KEY, device_hash TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
      avatar INTEGER NOT NULL, created INTEGER NOT NULL, last_seen INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS games(
      id TEXT PRIMARY KEY, room_code TEXT NOT NULL, mode TEXT NOT NULL, size INTEGER NOT NULL,
      started INTEGER NOT NULL, ended INTEGER, winner TEXT, status TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS game_players(
      game_id TEXT NOT NULL REFERENCES games(id), seat INTEGER NOT NULL,
      player_id TEXT REFERENCES players(id), name TEXT NOT NULL, hero TEXT NOT NULL,
      role TEXT NOT NULL, result TEXT NOT NULL,
      PRIMARY KEY(game_id,seat), UNIQUE(game_id,player_id));
    CREATE TABLE IF NOT EXISTS reports(game_id TEXT PRIMARY KEY REFERENCES games(id),payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS game_pauses(
      game_id TEXT PRIMARY KEY REFERENCES games(id),duration INTEGER NOT NULL,since INTEGER);
    CREATE TABLE IF NOT EXISTS skill_activity(
      game_id TEXT NOT NULL REFERENCES games(id),seat INTEGER NOT NULL,triggered INTEGER NOT NULL,
      PRIMARY KEY(game_id,seat));
    CREATE INDEX IF NOT EXISTS history_by_player ON game_players(player_id,game_id);
    CREATE INDEX IF NOT EXISTS games_by_time ON games(started DESC);
    CREATE INDEX IF NOT EXISTS active_players ON players(last_seen DESC);
    PRAGMA user_version=2;
  `)
}
// Old JSON files are imported once, after validation and before an atomic swap.
function migrate(path:string){
  if(path===':memory:'||!existsSync(path))return
  const fd=openSync(path,'r'),buf=Buffer.alloc(32)
  try{
    const n=readSync(fd,buf,0,buf.length,0)
    if(!n||buf.toString('ascii',0,16)==='SQLite format 3\0')return
    if(!buf.toString('utf8',0,n).trimStart().startsWith('['))throw Error('无法识别房间存档，已停止写入')
  }finally{closeSync(fd)}
  const rooms:RecordRoom[]=JSON.parse(readFileSync(path,'utf8'))
  const tmp=path+'.'+uid()+'.tmp',db=new DatabaseSync(tmp)
  try{
    schema(db)
    for(const row of rooms){
      if(!row.r?.code||!Array.isArray(row.keys))throw Error('旧存档不完整')
      protect(row)
      db.prepare('INSERT INTO rooms VALUES(?,?)').run(row.r.code,JSON.stringify(row))
    }
  }finally{db.close()}
  const backup=path+'.'+Date.now()+'.legacy.json'
  copyFileSync(path,backup);chmodSync(backup,0o600)
  renameSync(tmp,path)
}

export function backupDb(db:DatabaseSync,path:string){
  const dir=join(dirname(path),'backups')
  mkdirSync(dir,{recursive:true,mode:0o700})
  const name='sgs-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+uid().slice(0,6)+'.db'
  const dest=join(dir,name)
  db.exportTo(dest)
  chmodSync(dest,0o600)
  const copy=new DatabaseSync(dest,{readOnly:true})
  try{
    if((copy.prepare('PRAGMA quick_check').get() as {quick_check?:string}|undefined)?.quick_check!=='ok')throw Error('备份校验失败')
  }finally{copy.close()}
  return name
}
export function openStore(path:string){
  migrate(path)
  const db=new DatabaseSync(path)
  if(path!==':memory:')chmodSync(path,0o600)
  if(Number((db.prepare('PRAGMA user_version').get() as {user_version?:number}|undefined)?.user_version)>2)throw Error('存档版本高于当前服务')
  db.exec('PRAGMA journal_mode=WAL')
  schema(db)
  const rooms=(db.prepare('SELECT payload FROM rooms').all() as {payload:string}[]).map(row=>JSON.parse(String(row.payload)) as RecordRoom)
  const upsert=db.prepare('INSERT OR REPLACE INTO rooms(code,payload) VALUES(?,?)')
  const erase=db.prepare('DELETE FROM rooms WHERE code=?')
  function transaction(fn:()=>void){
    db.exec('BEGIN IMMEDIATE')
    try{fn();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
  }
  const find=db.prepare('SELECT id,name,avatar,created,last_seen FROM players WHERE device_hash=?')
  const player=(key:string)=>find.get(key) as {id:string,name:string,avatar:number,created:number,last_seen:number}|undefined
  const recordPlayer=db.prepare(`INSERT INTO players VALUES(?,?,?,?,?,?)
    ON CONFLICT(device_hash) DO UPDATE SET name=excluded.name,avatar=excluded.avatar,last_seen=excluded.last_seen`)
  const initGame=db.prepare("INSERT INTO games VALUES(?,?,?,?,?,NULL,NULL,'playing')")
  const initSeat=db.prepare("INSERT INTO game_players VALUES(?,?,?,?,?,?,'playing')")
  const result=db.prepare("UPDATE game_players SET result=? WHERE game_id=? AND seat=? AND result='playing'")
  const finished=db.prepare("UPDATE games SET ended=?,winner=?,status='finished' WHERE id=? AND status='playing'")
  function updateGame(rec:RecordRoom){
    const {r,updated}=rec,d=r.classic
    if(!d){delete rec.gameId;return}
    if(!rec.gameId){
      rec.gameId=uid()
      const mode=d.nation?'国战':r.size===2?'单挑':r.size===3?'斗地主':'身份局'
      initGame.run(rec.gameId,r.code,mode,r.size,d.started??updated)
      d.ps.forEach((u,i)=>{
        const name=heroes[u.hero].name+(u.second==null?'':' · '+heroes[u.second].name)
        initSeat.run(rec.gameId!,i,rec.players?.[i]??null,r.people[i].name,name,u.role)
      })
    }
    if(r.paused||r.pausedMs!=null){
      db.prepare(`INSERT INTO game_pauses VALUES(?,?,?)
        ON CONFLICT(game_id) DO UPDATE SET duration=excluded.duration,since=excluded.since
        WHERE duration!=excluded.duration OR since IS NOT excluded.since`).run(rec.gameId,r.pausedMs??0,r.paused?.since??null)
    }
    if(r.phase==='classic'){
      r.people.forEach((u,i)=>{if(u.bot&&rec.players?.[i])result.run('left',rec.gameId!,i)})
    }
    if(d.winner&&finished.run(updated,d.winner,rec.gameId).changes){
      // Archive only public information. Never send seeds, action streams or private card IDs.
      const report={lines:d.log,frames:d.frames,remaining:d.deck.length,discarded:d.bin.length,winner:d.winner,
        rows:d.ps.map(u=>({hero:heroes[u.hero].name+(u.second!=null?' · '+heroes[u.second].name:''),role:u.role,damage:u.score?.damage??0,kills:u.score?.kills??0,healing:u.score?.healing??0}))}
      db.prepare('INSERT INTO reports VALUES (?,?)').run(rec.gameId,JSON.stringify(report))
      d.ps.forEach(({role},i)=>{
        if(d.rules)db.prepare('INSERT INTO skill_activity VALUES (?,?,?)').run(rec.gameId!,i,Number(!!d.triggered?.includes(i)))
        const won=d.winner==='主公与忠臣'?['主公','忠臣'].includes(role):d.winner===role+(d.nation?'势力':'')
        result.run(d.winner==='和局'?'draw':won?'win':'loss',rec.gameId!,i)
      })
    }
  }
  function save(rec:RecordRoom,join?:Registration){
    protect(rec)
    transaction(()=>{
      if(join){
        recordPlayer.run(uid(),join.digest,join.name,join.avatar,rec.updated,rec.updated)
        rec.players![join.seat]=player(join.digest)!.id
      }
      updateGame(rec)
      upsert.run(rec.r.code,JSON.stringify(rec))
    })
  }
  function remove(code:string,gameId?:string,left?:number){
    transaction(()=>{
      if(gameId){
        if(left!=null)result.run('left',gameId,left)
        db.prepare("UPDATE games SET ended=?,status='aborted' WHERE id=? AND status='playing'").run(Date.now(),gameId)
        db.prepare("UPDATE game_players SET result='aborted' WHERE game_id=? AND result='playing'").run(gameId)
      }
      erase.run(code)
    })
  }
  const stats=`count(CASE WHEN result IN ('win','loss','draw') THEN 1 END) games,
    count(CASE WHEN result='win' THEN 1 END) wins,
    count(CASE WHEN result='draw' THEN 1 END) draws,
    count(CASE WHEN result='left' THEN 1 END) departures`
  function profile(key:string){
    const user=player(key)
    if(!user)return null
    const results=db.prepare('SELECT '+stats+' FROM game_players WHERE player_id=?').get(user.id) as {games:number,wins:number,draws:number,departures:number}
    const history=db.prepare(`SELECT g.mode,g.size,g.started,g.ended,g.winner,p.hero,p.role,p.result,r.game_id report
      FROM game_players p JOIN games g ON g.id=p.game_id LEFT JOIN reports r ON r.game_id=g.id AND p.result IN ('win','loss','draw') WHERE p.player_id=? AND p.result!='playing'
      ORDER BY g.started DESC LIMIT 20`).all(user.id)
    const heroes=db.prepare(`SELECT hero,count(*) games,sum(result='win') wins FROM game_players
      WHERE player_id=? AND result IN ('win','loss','draw') GROUP BY hero ORDER BY games DESC, wins DESC, hero`).all(user.id)
    const ranking=db.prepare(`WITH totals AS (
        SELECT player_id,count(*) games,sum(result='win') wins FROM game_players
        WHERE player_id IS NOT NULL AND result IN ('win','loss','draw') GROUP BY player_id
      ), positions AS (
        SELECT row_number() OVER(ORDER BY wins DESC, games ASC, player_id) place, player_id=? mine, games,wins FROM totals
      ) SELECT * FROM positions WHERE place<=10 OR mine ORDER BY place`).all(user.id)
    const roles=db.prepare(`SELECT role,count(*) games,sum(result='win') wins FROM game_players
      WHERE player_id=? AND result IN ('win','loss','draw') GROUP BY role ORDER BY games DESC,role`).all(user.id)
    return {...user,...results,history,heroes,roles,ranking}
  }
  function report(key:string,id:string){
    const row=db.prepare(`SELECT r.payload FROM reports r JOIN game_players g ON r.game_id=g.game_id
      JOIN players p ON p.id=g.player_id WHERE r.game_id=? AND p.device_hash=? AND g.result IN ('win','loss','draw')`).get(id,key) as {payload:string}|undefined
    return row?JSON.parse(row.payload):null
  }
  function summary(search:string,page:number){
    const query=search.trim().slice(0,40)
    const filter=' WHERE instr(p.name,?)>0 OR instr(p.id,?)>0 '
    const total=(db.prepare('SELECT count(*) n FROM players p'+filter).get(query,query) as {n:number}).n
    const users=db.prepare('SELECT p.id,p.name,p.created,p.last_seen,'+stats+
      ' FROM players p LEFT JOIN game_players s ON p.id=s.player_id'+filter+' GROUP BY p.id ORDER BY p.last_seen DESC LIMIT 25 OFFSET ?').all(query,query,page*25)
    const games=db.prepare('SELECT id,room_code,mode,size,started,ended,status,winner FROM games ORDER BY started DESC LIMIT 30').all()
    const counts=db.prepare("SELECT (SELECT count(*) FROM players) users,(SELECT count(*) FROM games WHERE status='finished') completed").get()
    const duration=db.prepare("SELECT round(avg(max(0,ended-started-coalesce(duration,0)))/1000) seconds FROM games LEFT JOIN game_pauses ON id=game_id WHERE status='finished'").get()
    const strength=db.prepare(`SELECT p.hero,count(*) games,sum(p.result='win') wins,
        count(a.triggered) tracked, coalesce(sum(a.triggered),0) triggered
      FROM game_players p LEFT JOIN skill_activity a ON a.game_id=p.game_id AND a.seat=p.seat
      WHERE p.result IN ('win','loss','draw') GROUP BY p.hero
      ORDER BY (count(*)>=10) DESC,avg(p.result='win') DESC,games DESC,p.hero`).all()
    const anomalies=db.prepare(`SELECT room_code,started,mode,status,winner,ended FROM games LEFT JOIN game_pauses ON id=game_id
      WHERE status='aborted' OR winner='和局' OR coalesce(ended,since,?)-started-coalesce(duration,0)>3600000
      ORDER BY started DESC LIMIT 100`).all(Date.now())
    return {total,users,games,counts,duration,strength,anomalies}
  }
  const policy=db.prepare("SELECT value FROM config WHERE name='bans'").get() as {value:string}|undefined
  return {bans:JSON.parse(policy?.value??'[]') as number[],
    setBans(ids:number[]){db.prepare("INSERT OR REPLACE INTO config VALUES('bans',?)").run(JSON.stringify(ids))},
    rooms,save,remove,player,profile,summary,report,
    seen(id:string){db.prepare('UPDATE players SET last_seen=? WHERE id=?').run(Date.now(),id)},
    health(){return (db.prepare('SELECT count(*) n FROM rooms').get() as {n:number}).n},
    backup(){return backupDb(db,path)},close(){db.close()}}
}
