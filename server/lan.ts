import {networkInterfaces} from 'node:os'
import type {Server} from 'node:http'
const number=(ip:string)=>ip.split('.').reduce((s,v)=>(s<<8)+Number(v),0)
function networks(){
  return Object.entries(networkInterfaces()).flatMap(([name,info])=>(
    /^en\w+$|^eth\d+$|^wl\w+|^以太网$|^Wi-Fi$/i.test(name)
    ?(info??[]).filter(i=>i.family==='IPv4'&&!i.internal&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address)):[]
  ))
}
export function lan(server:Server,port:number){
  // Wi-Fi and hotspot changes must not leave stale invitation links or subnet filters.
  server.on('connection',s=>{
    const ip=s.remoteAddress??''
    if(ip==='127.0.0.1')return
    if(!networks().some(n=>s.localAddress===n.address&&((number(n.address)^number(ip))&number(n.netmask))===0))s.destroy()
  })
  return ()=>networks().map(n=>'http://'+n.address+':'+port)
}
