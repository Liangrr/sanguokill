<script setup lang="ts">
import {computed,ref} from 'vue'
import {Ban,Check,ChevronDown,ChevronUp,RotateCcw} from 'lucide-vue-next'
import {officers} from '../shared/book'
import {series} from '../shared/expansion'
import {allHeroIds,capacity,poolError,poolIds,poolName,presets,readPool} from '../shared/pool'
import type {HeroPool} from '../shared/pool'
import GeneralFace from './GeneralFace.vue'
const props=defineProps<{fixed?:number[],model:HeroPool,manual:boolean,n:number,room:boolean,locked:boolean,busy:boolean}>()
const emit=defineEmits<{apply:[pool:HeroPool,manual:boolean]}>()
const manualPick=ref(props.manual),scope=ref('version')
function ban(id:number){
  const h=officers[id]
  const ids=allHeroIds.filter(i=>scope.value==='person'?officers[i].person===h.person:scope.value==='series'?officers[i].group===h.group:i===id)
  const bans=new Set(draft.value.bans),clear=bans.has(id)
  for(const v of ids)if(clear&&!props.fixed?.includes(v))bans.delete(v);else bans.add(v)
  draft.value.bans=Array.from(bans).sort((a,b)=>a-b)
}
function setWeight(i:number,n:number){
  const weights=draft.value.weights??series.map(()=>1)
  weights[i]=n;draft.value.weights=weights
}
function changeSeries(i:number){
  toggle(draft.value.active,i)
  if(!draft.value.active.includes(i)&&draft.value.guarantee===i)delete draft.value.guarantee
}
const draft=ref(readPool(props.model,0)),open=ref(false),query=ref(''),onlyBans=ref(false)
const groups=series.map((_,k)=>allHeroIds.filter(h=>officers[h].group===k))
const enabled=computed(()=>poolIds(draft.value))
const error=computed(()=>poolError(draft.value,props.n))
const list=computed(()=>allHeroIds.filter(h=>{
  const hero=officers[h]
  return (onlyBans.value?draft.value.bans.includes(h):draft.value.active.includes(hero.group))&&
    (series[hero.group]+hero.name+hero.skills.map(x=>x[0]).join('')).toLowerCase().includes(query.value.trim().toLowerCase())
}))
function toggle(list:number[],i:number){
  if(list.includes(i))list.splice(list.indexOf(i),1)
  else{list.push(i);list.sort((a,b)=>a-b)}
}
function preset(p:HeroPool){
  draft.value=readPool({...p,bans:draft.value.bans,same:draft.value.same},0)
  onlyBans.value=false
}
</script>
<template>
  <div class="poolBox">
    <div v-if="!locked" class="quick">
      <button v-for="(p,label) in presets" :key="label" :aria-pressed="poolName(draft)===label" @click="preset(p)">{{label}}</button>
    </div>
    <div class="heading"><strong>出战系列</strong><span>{{locked?'由房主设置':'可多选'}} · 已开 {{draft.active.length}} / 16</span></div>
    <div class="seriesGrid">
      <button v-for="(name,i) in series" :key="name" :aria-label="name" :aria-pressed="draft.active.includes(i)" :disabled="locked" @click="changeSeries(i)">
        <span class="sigil" :data-group="i">{{['标','界','SP','神'][i]||(i===10?'将':name)}}</span>
        <span>{{name}}<small>{{groups[i].filter(h=>!draft.bans.includes(h)).length}} 张</small></span>
        <Check v-if="draft.active.includes(i)"/>
      </button>
    </div>
    <div class="limits">
      <label>神将上限
        <select v-model.number="draft.cap" aria-label="神将上限" :disabled="locked||!draft.active.includes(3)">
          <option :value="0">不限</option><option v-for="i in 12" :key="i" :value="i">{{i}} 席</option>
        </select>
      </label>
      <button role="switch" :aria-checked="draft.same" :disabled="locked" @click="draft.same=!draft.same">同名不同版同场 <span>{{draft.same?'开':'关'}}</span></button>
    </div>
    <div class="pickRow">
      <button role="switch" :aria-checked="manualPick" :disabled="locked" @click="manualPick=!manualPick">{{room?'':'好友房 · '}}允许自选武将
        <strong>{{manualPick?'开':'关'}}</strong>
      </button>
      <small>{{manualPick?(n>=4?'主公优先，其他玩家随后选将':'准备前选将'):'包括房主在内，全员随机分配'}}</small>
    </div>
    <details class="extraRules">
      <summary>{{!manualPick?'全员随机':draft.free?'全池自选':'随机候选'}} · 换将与系列权重</summary>
      <fieldset :disabled="locked" class="tuning">
        <label>选将方式<select aria-label="选将方式" :value="manualPick?(draft.free?'all':'draft'):'auto'" @change="manualPick=($event.target as HTMLSelectElement).value!=='auto';draft.free=($event.target as HTMLSelectElement).value==='all'">
          <option value="draft">随机候选</option><option value="all">全池自选</option><option value="auto">全员随机</option>
        </select></label>
        <template v-if="manualPick&&!draft.free">
          <label>换将次数<select aria-label="换将次数" v-model="draft.redraws"><option :value="undefined">0 次</option><option v-for="n in 3" :key="n" :value="n">{{n}} 次</option></select></label>
          <label>候选保底<select aria-label="候选保底" v-model="draft.guarantee"><option :value="undefined">关闭</option><option v-for="i in draft.active" :key="i" :value="i">{{series[i]}}</option></select></label>
        </template>
        <label v-for="i in draft.active" :key="i">{{series[i]}}<select :aria-label="series[i]+'权重'" :value="draft.weights?.[i]??1" @change="setWeight(i,Number(($event.target as HTMLSelectElement).value))"><option v-for="n in 5" :key="n" :value="n">{{n}} 倍</option></select></label>
      </fieldset>
      <p>权重按每张牌计算。保底仅在仍有合法候选时生效。换将不延长倒计时。全员随机仅用于好友房。</p>
    </details>
    <button class="banToggle" :aria-expanded="open" @click="open=!open">
      <Ban/>{{locked?'查看武将与禁将':'逐张禁将'}} · 已禁 {{draft.bans.length}} 张
      <ChevronUp v-if="open"/><ChevronDown v-else/>
    </button>
    <div v-if="open" class="banBox">
      <div v-if="!locked" class="presetLine"><label>禁用范围 <select aria-label="禁用范围" v-model="scope"><option value="version">当前版本</option><option value="person">同一人物全部版本</option><option value="series">整个系列</option></select></label><small>点击已禁武将可解禁</small></div>
      <div class="filter">
        <input v-model="query" placeholder="武将、技能或系列" aria-label="搜索禁将"/>
        <button :aria-pressed="onlyBans" @click="onlyBans=!onlyBans">仅已禁</button>
        <button v-if="!locked" @click="draft.bans=[...(fixed??[])]"><RotateCcw/>清空</button>
      </div>
      <div class="facesGrid">
        <button v-for="id in list" :key="id" :disabled="locked||fixed?.includes(id)" :aria-label="officers[id].name" :aria-pressed="draft.bans.includes(id)" @click="ban(id)">
          <GeneralFace :id="id"/><span>{{officers[id].name}}<small>{{fixed?.includes(id)?'本服禁用':draft.bans.includes(id)?'已禁用':series[officers[id].group]}}</small></span>
        </button>
      </div>
      <p v-if="!list.length">没有匹配的武将</p>
    </div>
    <p v-if="!locked">{{room?'修改后会重新发候选，其他玩家需要重新准备。':'用于单人演练和新建好友房。可在「换将」中指定演练武将。'}}切换预设保留禁将和同名设置。</p>
    <div class="saveRow">
      <span aria-live="polite" :class="{warning:error}">{{error||('可选 '+enabled.length+' 张 · 可容纳 '+capacity(draft)+' 席')}}<small v-if="!error">本局 {{n}} 人 · {{draft.same?'相同版本不可重复':'每个人物限一席'}}</small></span>
      <button v-if="!locked" class="primary" :disabled="busy||!!error" @click="emit('apply',readPool(draft,n),manualPick)">{{room?'更新房间':'应用武将池'}}</button>
    </div>
  </div>
</template>
<style scoped>
.tuning{display:grid;grid-template-columns:repeat(auto-fit,minmax(144px,1fr));border:0;gap:8px 14px;padding:8px 0}
.tuning label{display:flex;align-items:center;justify-content:space-between;font-size:13px}
.poolBox select{font:inherit;color:var(--gold);background:#071c24;border:1px solid var(--hair);border-radius:4px;padding:6px 3px;max-width:100%}
.banBox .presetLine{margin:6px 0}
.poolBox{font-size:14px;line-height:1.5;text-align:left}
.quick,.heading,.limits,.limits label,.filter,.saveRow{display:flex;align-items:center;justify-content:space-between;gap:8px}
.quick button,.filter button,.limits select,.limits button span{color:var(--faint);border-radius:5px;border:1px solid var(--hair);background:#081c24;padding:5px 10px;min-height:34px;font:inherit;white-space:nowrap}
.quick button{flex:1}
.quick button[aria-pressed=true],.filter button[aria-pressed=true],.limits [aria-checked=true] span{color:var(--gold);background:#7b502c66;border-color:var(--gold)}
.heading{margin:14px 0 8px}.heading strong{font:21px var(--brush);color:var(--gold)}
.heading span,.poolBox small,.poolBox p{color:var(--faint);font-size:12px}
.poolBox p{margin:7px 0;text-align:left}.poolBox small{display:block}
.seriesGrid,.facesGrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}
.seriesGrid button,.facesGrid button{position:relative;justify-content:flex-start;text-align:left;line-height:1.4;min-width:0;min-height:54px;padding:6px 10px;border:1px solid #c8ab7333;background:#04162080;border-radius:6px;color:var(--faint)}
.seriesGrid button[aria-pressed=true]{color:#ffe5ad;border-color:#eac486bb;background:linear-gradient(105deg,#65543884,#56452f44)}
.seriesGrid svg{position:absolute;right:6px;top:6px;color:var(--gold);width:15px;stroke-width:3}
.sigil{display:grid;place-items:center;width:30px;height:32px;flex:none;border:1px solid #d5be9288;color:#ffe4af;background:#17504e;border-radius:4px;font:19px var(--brush)}
.sigil[data-group="0"],.sigil[data-group="10"]{background:#604730}.sigil[data-group="1"],.sigil[data-group="7"]{background:#235378}.sigil[data-group="2"],.sigil[data-group="8"]{background:#603959}.sigil[data-group="3"],.sigil[data-group="5"]{background:#8c3825}
.limits{border-block:1px solid #c8ab7336;margin:13px 0 3px;padding:5px 0;flex-wrap:wrap}
.limits button span{min-height:unset}.limits select:disabled{opacity:.6}
.pickRow{display:flex;align-items:center;justify-content:space-between;gap:7px;border-bottom:1px solid #c8ab7336}
.pickRow button{white-space:nowrap}.pickRow strong{border:1px solid var(--hair);border-radius:5px;padding:3px 7px}
.pickRow button[aria-checked=true] strong{color:var(--gold);background:#7b502c66;border-color:var(--gold)}
.pickRow small{text-align:right}
.banToggle{width:100%;color:var(--gold);justify-content:flex-start}.banToggle svg:last-child{margin-left:auto}
.filter{margin-bottom:8px}.filter input{font-size:14px;margin:0;padding:8px;min-width:0}.filter button{gap:4px}
.facesGrid{max-height:31svh;overflow:auto;overscroll-behavior:contain}
.facesGrid .generalFace{width:34px}.facesGrid button[aria-pressed=true]{border-color:#da8d75;background:#98372555;color:#ffd3c5}.facesGrid button[aria-pressed=true] small{color:#f8a789}
.saveRow{position:sticky;bottom:-1px;background:#102832;border-top:1px solid var(--hair);padding:12px 0 4px;color:var(--gold);z-index:2}
.saveRow .primary{width:auto;min-width:155px;min-height:42px;font-size:17px}
.warning{color:#ffb49a}.primary:disabled{opacity:.5}
@media(max-width:690px){
  .seriesGrid,.facesGrid{grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}
  .poolBox,.quick button,.filter button{font-size:12px}.quick,.limits,.limits label,.filter{gap:4px}
  .quick button,.filter button,.limits select,.limits button span{padding:4px}
  .seriesGrid button,.facesGrid button{padding:5px;gap:5px;min-height:45px}
  .sigil{width:22px;height:27px;font-size:15px}.seriesGrid svg{width:11px;right:4px;top:auto;bottom:4px}
  .poolBox small{font-size:11px}.facesGrid .generalFace{width:26px}
  .saveRow .primary{min-width:106px;padding:6px;font-size:15px}.heading{margin-top:8px}.limits{margin-top:8px}
}
@media(max-width:375px){.facesGrid{grid-template-columns:1fr 1fr}.limits button{gap:3px}.seriesGrid svg{display:none}.seriesGrid button{gap:3px;padding:3px}}
</style>
