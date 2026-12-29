<script setup lang="ts">
import {ref} from 'vue'
import MatchStats from './MatchStats.vue'
import BattleLog from './BattleLog.vue'
import {account,busy,enter,loadAccount,profileState} from './session'
type Report={frames?:number[][],lines:string[],winner:string,remaining:number,discarded:number,rows:Array<{hero:string,role:string,damage:number,kills:number,healing:number}>}
const report=ref<Report>(),pending=ref(false),failed=ref(false)
async function replay(id:string){
  if(pending.value)return
  pending.value=true;failed.value=false
  try{
    const res=await fetch('/api/report/'+id,{headers:{'X-SGS-Client':'1'},cache:'no-store'})
    if(!res.ok)throw Error()
    report.value=await res.json()
    document.querySelector('.modal')?.scrollTo(0,0)
  }catch{failed.value=true}
  finally{pending.value=false}
}
const labels:Record<string,string>={win:'胜利',loss:'落败',draw:'和局',left:'提前离开',aborted:'已中止'}
const states:Record<string,string>={lobby:'等待开战',draft:'选将中',classic:'对战中',end:'已结束'}
const format=(t:number)=>new Date(t).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})
</script>
<template>
  <div class="playerHistory">
    <p v-if="profileState==='loading'">正在读取记录…</p>
    <div v-else-if="profileState==='error'"><p>服务暂时无法连接</p><button class="secondary" @click="loadAccount">重试</button></div>
    <template v-else-if="report">
      <button class="logMore" @click="report=undefined">返回战绩</button>
      <h3>{{report.winner==='和局'?'和局':report.winner+'获胜'}}</h3>
      <MatchStats :rows="report.rows"/>
      <BattleLog archived :frames="report.frames" :rows="report.rows" :lines="report.lines" :remaining="report.remaining" :discarded="report.discarded"/>
    </template>
    <template v-else-if="account">
      <p class="guestId">{{account.name}}　玩家编号 {{account.id}}</p>
      <div class="statsRow"><span><b>{{account.games}}</b>完赛</span><span><b>{{account.wins}}</b>胜</span><span><b>{{account.games-account.wins-account.draws}}</b>负</span><span><b>{{account.draws}}</b>平</span></div>
      <div class="returnRoom" v-for="r in account.rooms" :key="r.code">
        <div><b>房间 {{r.code}}</b><small>{{r.size}} 人 · {{r.paused?'已暂停':states[r.phase]}} {{r.online?'· 已在其他页面入席':''}}</small></div>
        <button class="secondary" :disabled="busy" @click="enter('recover',r.code)">{{r.online?'切换至此页':'回到房间'}}</button>
      </div>
      <p v-if="account.heroes?.length">常用武将　<b>{{account.heroes.slice(0,3).map(h=>h.hero).join('、')}}</b></p>
      <details v-if="account.roles?.length"><summary>身份与势力胜率</summary>
        <div class="resultRow" v-for="h in account.roles" :key="h.role">{{h.role}}<span>{{h.wins}} 胜 / {{h.games}} 场 · {{Math.round(100*h.wins/h.games)}}%</span></div>
      </details>
      <details v-if="account.heroes?.length"><summary>武将胜率</summary><small>出场率按本人联机完赛场次计算，含随机分配。</small>
        <div class="resultRow" v-for="h in account.heroes" :key="h.hero">{{h.hero}} · 出场 {{Math.round(h.games*100/account.games)}}%<span>{{h.wins}} 胜 / {{h.games}} 场 · {{Math.round(100*h.wins/h.games)}}%</span></div>
      </details>
      <details v-if="account.ranking?.length"><summary>本服胜场榜 · 匿名</summary>
        <small>前十名和我的名次，同胜场按完赛场数从少到多排列。</small>
        <table class="matchScores"><tbody><tr v-for="r in account.ranking" :key="r.place" :class="{mine:r.mine}"><th>第 {{r.place}} 名 {{r.mine?' · 我':''}}</th><td>{{r.wins}} 胜</td><td>{{r.games}} 场</td></tr></tbody></table>
      </details>
      <h3>最近联机记录</h3>
      <p v-if="failed">战报读取失败，请重试</p>
      <p v-if="!account.history.length">暂时没有结束的对局</p>
      <div v-for="(g,i) in account.history" :key="i" class="resultRow">
        <span><b>{{g.hero}}</b> · {{g.role}}<small>{{format(g.started)}}　{{g.size}} 人{{g.mode}}</small></span>
        <button v-if="g.report" :disabled="pending" @click="replay(g.report)" style="color:var(--gold)">回放</button>
        <em :class="g.result">{{labels[g.result]}}</em>
      </div>
      <p>共提前离开 {{account.departures}} 场。最多展示最近 20 条记录。</p>
    </template>
    <p v-else>首次创建或加入联机房间时会生成玩家编号。完成对局后，可在这里查看战绩。</p>
    <p class="accountNote">同一浏览器和游戏地址下，改昵称仍保留战绩。清除 Cookie、换设备或更换地址后会获得新编号。单人演练不计入联机战绩。</p>
  </div>
</template>
<style>
.classicSetup .historyKey{color:#ffdc97;border-inline:1px solid #efd19c44;flex:auto;margin:0 5px}
.playerHistory .guestId{font-size:14px;text-align:center}
.playerHistory summary{color:var(--gold);padding:9px 0;cursor:pointer}.playerHistory h3{margin:18px 0 8px}
.playerHistory .statsRow{display:grid;grid-template-columns:repeat(4,1fr);gap:.42em;margin-bottom:12px}
.statsRow span{text-align:center;padding:8px 2px;color:#aec1c8;background:#07182099;border-radius:5px;font-size:13px}
.statsRow b{display:block;color:var(--gold);font:26px Georgia}
.playerHistory .resultRow,.playerHistory .returnRoom{display:flex;align-items:center;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--hair)}
.playerHistory .returnRoom .secondary{width:auto;font-size:14px;min-height:36px;margin:0;padding:.45em .85em}
.playerHistory small{display:block;color:#bbcbc9;margin-top:3px}
.playerHistory .win{color:#9adca2}
.playerHistory .loss{color:#ff9b80}
.playerHistory .accountNote{font-size:13px;line-height:1.6;color:#aebec3}
@media(max-width:365px){.classicSetup button{font-size:12px;padding:0 3px}}
</style>
