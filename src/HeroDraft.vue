<script setup lang="ts">
import {computed,onUnmounted,ref,watch} from 'vue'
import {Check,Crown,Hourglass} from 'lucide-vue-next'
import type {Snap} from '../shared/room'
import {officers} from '../shared/book'
import {series} from '../shared/expansion'
import {roleGoal} from '../shared/classic'
import {portraitStyle} from './portraits'
import {act,busy,delta,offline} from './session'
import {favorites} from './preferences'
import GeneralFace from './GeneralFace.vue'

const props=defineProps<{s:Snap,selection:NonNullable<Snap['selection']>}>()
const lordStage=computed(()=>props.selection.lordHero==null)
const mine=computed(()=>props.selection.lord===props.s.me)
const search=ref('')
const filtered=computed(()=>(props.s.draft??[]).filter(id=>(officers[id].name+series[officers[id].group]+officers[id].skills.map(x=>x[0]).join('')).toLowerCase().includes(search.value.toLowerCase().trim())).sort((a,b)=>Number(favorites.value.includes(b))-Number(favorites.value.includes(a))))
const preview=ref<number>()
const replaced=ref(false)
const hero=computed(()=>preview.value==null?undefined:officers[preview.value])
const clock=ref(Date.now())
const timer=window.setInterval(()=>clock.value=Date.now(),200)
onUnmounted(()=>clearInterval(timer))
const left=computed(()=>Math.max(0,Math.ceil((props.s.deadline-clock.value-delta.value)/1000)))
const locked=computed(()=>props.s.pick!=null)
watch(()=>props.s.redraws,(n,old)=>{if(n!=null&&old!=null&&n<old){preview.value=undefined;replaced.value=false}})
watch(()=>props.s.draft,(now,old)=>{
  if(!now){preview.value=undefined;return}
  if(old&&preview.value!=null&&!now.includes(preview.value))replaced.value=true
  if(preview.value==null||!now.includes(preview.value))preview.value=filtered.value[0]??now[0]
},{immediate:true})
watch(search,()=>{if(!filtered.value.includes(preview.value!))preview.value=filtered.value[0]})
function confirm(){
  if(preview.value!=null&&props.s.draft?.includes(preview.value)&&!replaced.value)
    void act('choose',{hero:preview.value})
}
</script>
<template>
  <main class="muster panel" :class="{awaiting:!s.draft}">
    <header>
      <span class="roleSeal" :data-role="selection.role">{{selection.role}}</span>
      <span class="goal">{{roleGoal[selection.role]}}</span>
      <span v-if="s.deadline" class="seconds" :class="{urgent:left<=5}"><Hourglass/>{{left}} 秒</span>
      <span v-else>单人演练</span>
    </header>
    <h2>{{lordStage?(mine?'主公选将':'等待主公选将'):locked?'已确认出战':'选择出战武将'}}</h2>
    <div class="lordLine" v-if="!lordStage">
      <GeneralFace :id="selection.lordHero!"/>主公 · {{officers[selection.lordHero!].name}}
      <span>已选 {{selection.locked.length}} / {{s.size}}</span>
    </div>
    <template v-if="s.draft">
      <div v-if="lordStage" class="subtitle">{{s.roster?.free?'全池自选 · '+s.draft.length+' 张':s.draft.length===5?'五选一':s.draft.length+' 名候选'}} · 确认后其他玩家开始选将</div>
      <input v-if="s.roster?.free" class="draftSearch" v-model="search" placeholder="搜索武将、系列或技能 · 收藏优先"/>
      <button v-if="s.redraws" class="redraw" :disabled="busy||offline" @click="act('redraw')">换一批 · 余 {{s.redraws}} 次</button>
      <div class="heroOptions" :class="{three:!lordStage,free:s.roster?.free}" :aria-label="s.roster?.free?'全池自选':s.draft.length===5?'五选一':s.draft.length===3?'三选一':s.draft.length+' 名候选'" >
        <button v-for="id in filtered" :key="id" :aria-pressed="preview===id" :aria-label="officers[id].name"
          :disabled="busy||offline" @click="preview=id;replaced=false">
          <i class="painting" :style="portraitStyle(id)"></i>
          <span class="faction" :data-team="officers[id].team">{{officers[id].team}}</span>
          <span v-if="officers[id].group" class="edition" :data-pack="officers[id].group">{{series[officers[id].group]}}</span>
          <Check v-if="preview===id" class="tick"/>
          <strong>{{favorites.includes(id)?'★ ':''}}{{officers[id].name}}</strong>
          <small>{{officers[id].hp+(mine?1:0)}} 体力</small>
        </button>
      </div>
      <div class="subtitle" v-if="!filtered.length">无匹配武将</div>
      <section v-if="hero" class="techniques" aria-live="polite">
        <div v-for="[name,desc] of hero.skills" :key="name" :class="{inactive:!mine&&name.includes('主公技')}">
          <b>{{name}}</b>{{desc}}
        </div>
      </section>
      <div class="commit">
        <button class="primary" :disabled="busy||offline||replaced||!hero||!filtered.includes(preview!)||!!s.deadline&&!left" @click="confirm">确认出战 · {{hero?.name}}</button>
        <small role="status">{{replaced?'有武将已被选走，已补发候选。请点选武将。':s.code?'超时自动从候选中随机选取':'点选武将查看技能，主公已加 1 点体力'}}</small>
      </div>
    </template>
    <div v-else class="waitState" role="status">
      <template v-if="s.pick!=null">
        <div class="chosenHero" :style="portraitStyle(s.pick)"></div>
        <strong>{{officers[s.pick].name}}</strong>
        <span>等待其他玩家确认，随后发放手牌</span>
      </template>
      <template v-else>
        <Crown class="crown"/>
        <strong>{{selection.lord+1}} 号位 · {{s.people[selection.lord].name}}</strong>
        <span>{{s.roster?.free?'主公确认后开放全池自选':'主公确认后，你将收到最多三名候选武将'}}</span>
      </template>
    </div>
  </main>
</template>
<style scoped>
.draftSearch{padding:7px 12px;margin:5px 0;font-size:14px}
.heroOptions.free{max-height:36svh;overflow:auto;padding:6px 3px;align-content:start;overscroll-behavior:contain}
.heroOptions.free button{max-width:125px}
.redraw{margin:4px auto;display:flex}
@media(max-height:520px) and (orientation:landscape){.heroOptions.free{max-height:29svh}.draftSearch,.redraw{margin:0;padding:3px 8px}}
.edition{position:absolute;top:45%;left:0;background:#152c3ce0;color:#f7ddb2;font-size:11px;padding:1px 5px;border-block:1px solid var(--hair)}
.edition[data-pack="3"]{background:#8d3e17ed}.edition[data-pack="2"]{background:#533264ed}

.muster{margin:auto;width:min(100%,940px);padding:clamp(15px,2.3vw,28px);background:linear-gradient(125deg,#17343cef,#081e28f7 72%);box-shadow:inset 0 0 40px #00111c66,0 22px 60px #0006}
.muster.awaiting{max-width:570px}
header,.lordLine,.subtitle,.commit,.waitState{display:flex;align-items:center;justify-content:center;gap:12px}
header{font-size:14px;color:var(--faint);padding-bottom:14px;border-bottom:1px solid var(--hair)}
.roleSeal{color:#fff1d3;background:#94452f;border:1px solid #dfb77d;border-radius:4px;padding:0 10px;font:21px/1.55 var(--brush);flex:none}
.roleSeal[data-role="反贼"]{background:#235c4b}.roleSeal[data-role="忠臣"]{background:#875a2f}.roleSeal[data-role="内奸"]{background:#624772}
.goal{flex:1}.seconds{display:flex;align-items:center;gap:5px;color:var(--gold);font-variant-numeric:tabular-nums}.seconds svg{width:16px}.urgent{color:#ff9b81}
.muster h2{margin:18px 0 6px;font-size:clamp(26px,3.4vw,38px);letter-spacing:.1em}
.lordLine,.subtitle{font-size:14px;color:var(--gold);gap:7px;min-height:30px}
.lordLine .generalFace{width:28px}.lordLine span{border-left:1px solid var(--hair);padding-left:12px;margin-left:5px;color:var(--faint)}
.heroOptions{--gap:clamp(7px,1.4vw,16px);display:flex;flex-wrap:wrap;justify-content:center;gap:var(--gap);margin:18px auto}
.heroOptions button,.chosenHero{border:1px solid #ba9f71;border-radius:7px;position:relative;overflow:hidden;isolation:isolate;aspect-ratio:3/4;background-color:#071821}
.heroOptions button{width:calc((100% - 4 * var(--gap)) / 5);flex-direction:column;justify-content:flex-end;padding-bottom:7px;gap:0;max-width:184px;min-height:0}
.painting,.heroOptions button:after{position:absolute;inset:0;z-index:-2;background-repeat:no-repeat;background-size:500% 500%}
.heroOptions button:after{content:'';z-index:-1;background:linear-gradient(transparent 49%,#080f19cf 82%,#070d12)}
.heroOptions button[aria-pressed=true]{border-color:#ffe3a5;box-shadow:0 0 0 2px #e4ac50,0 0 21px #f8ab4955;transform:translateY(-3px)}
.heroOptions button[aria-pressed=false] .painting{filter:brightness(.83)}
.faction,.tick{position:absolute;top:4px;left:4px;font:18px/1.4 var(--brush);width:24px;border-radius:4px;background:#322341e8;border:1px solid #ebd5a3b0}
.faction[data-team="魏"]{background:#203e6ee8}.faction[data-team="蜀"]{background:#90292ee8}.faction[data-team="吴"]{background:#145649e8}
.tick{left:auto;right:4px;background:#ffde98;color:#3e240d;height:23px;padding:2px;stroke-width:3}
.heroOptions strong,.waitState strong{font:clamp(19px,2.5vw,28px)/1.2 var(--brush);text-shadow:0 1px 4px #000}
.heroOptions small{color:var(--gold);font-size:13px;line-height:1.35}
.techniques{font-size:14px;line-height:1.65;color:#e6eae2;max-width:680px;margin:auto;min-height:4.95em}
.techniques b{font:19px var(--brush);color:var(--gold);margin-right:9px}.inactive{opacity:.65}
.commit,.waitState{flex-direction:column;color:var(--faint)}.commit{margin-top:12px;gap:6px;text-align:center}.commit .primary{max-width:330px;min-height:46px}
.waitState{text-align:center;padding:26px 0 34px}.waitState strong{color:var(--gold);overflow-wrap:anywhere}
.chosenHero{width:120px;background-size:500% 500%}.crown{width:70px;height:70px;stroke-width:1;color:var(--gold)}
.painting,.chosenHero{background-image:url(/warriors.webp)}
@media(max-width:610px) and (orientation:portrait){
  .heroOptions button{width:calc((100% - 2 * var(--gap)) / 3);max-width:16svh}
  .heroOptions{margin:14px 0}.muster h2{margin-top:11px}
  header,.subtitle,.lordLine,.techniques{font-size:13px}header{gap:7px;padding-bottom:10px}
  .muster{padding:12px}.roleSeal{font-size:18px;padding:0 6px}.heroOptions small{font-size:11px}.heroOptions button{padding-bottom:4px}
  .tick,.faction{font-size:14px;width:19px;height:20px}
}
@media(max-height:520px) and (orientation:landscape){
  .muster{padding:8px 14px;display:grid;grid-template-columns:1fr 1fr;gap:4px 12px}
  header,.heroOptions,.waitState{grid-column:1/-1}header{padding-bottom:5px;font-size:12px}.roleSeal{font-size:15px}
  .muster h2{margin:2px;font-size:22px}.subtitle,.lordLine{font-size:12px;min-height:22px}
  .heroOptions{width:100%;margin:4px auto}.heroOptions button{max-width:25svh;padding-bottom:2px}
  .techniques{font-size:12px;line-height:1.4;min-height:0}.techniques b{font-size:15px}
  .heroOptions strong{font-size:17px}.heroOptions small{font-size:10px}
  .commit{margin:auto;width:100%;gap:3px}.commit .primary{min-height:38px;font-size:16px}.commit small{font-size:11px}
  .waitState{padding:8px}.chosenHero{width:70px}
}
@media(max-height:685px) and (orientation:portrait){
  .muster{padding:9px 11px}
  header{padding-bottom:5px}
  .muster h2{font-size:23px;margin:6px 0 2px}
  .subtitle{min-height:18px;font-size:12px}
  .heroOptions{margin:10px auto 7px}
  .heroOptions:not(.three) button{max-width:13svh}
  .heroOptions strong{font-size:17px}
  .techniques{line-height:1.4;min-height:0}
  .techniques b{font-size:16px}
  .commit{margin-top:7px;gap:3px}
  .commit .primary{padding:6px;min-height:42px}
}
@media(max-height:365px) and (orientation:landscape){
  .muster{padding:4px 10px;row-gap:2px}
  .heroOptions button{max-width:21svh}
  .heroOptions .faction,.tick{font-size:13px;width:17px;height:17px}
  .techniques{line-height:1.32;max-height:25svh;overflow:auto}
  .commit .primary{padding-block:5px}
}
</style>
