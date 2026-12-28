<script setup lang="ts">
import {computed,ref} from 'vue'
import {officers as heroes,heroIds,catalog,reference} from '../shared/book.ts'
import {general,modal,practice,variant,size,fixedPractice} from './session'
import CardFX from './CardFX.vue'
import {skills} from './effects'
import {pack} from '../shared/classic'
import PaperCard from './PaperCard.vue'
import GeneralFace from './GeneralFace.vue'
const p=defineProps<{roster:boolean,canPick:boolean}>()
const built=import.meta.env.PROD
const preview=ref(''),revision=ref(0)
const demos=computed(()=>p.roster?[...skills]:Object.keys(catalog))
const previewHero=computed(()=>heroes.findIndex(h=>h.skills.some(([n])=>n.split('（')[0]===preview.value)))
function show(name:string){preview.value=name;revision.value++}
const tab=ref('全部'),query=ref('')
const list=computed(()=>heroIds.map(i=>({...heroes[i],i})).filter(h=>(tab.value==='全部'||tab.value===h.team)&&JSON.stringify(h).includes(query.value.trim())))
const cards=computed(()=>Object.entries(catalog).filter(([n,c])=>(tab.value==='全部'||(tab.value==='装备'?!c.type.includes('锦囊')&&c.type!=='基本牌':c.type.includes(tab.value)))&&(n+c.text).includes(query.value.trim())))
const identity=computed(()=>variant.value==='classic'&&size.value>=4)
function pick(i:number){
  if(!p.canPick)return
  general.value=i
  if(identity.value)fixedPractice.value=true
  modal.value=''
}
</script>
<template>
  <template v-if="roster">
    <p>基础武将 {{heroIds.length}} 位 · {{canPick?'点选武将可指定单人演练用将。好友房按房主设置选将，国战随机配对。主公技仅在担任主公时生效。':'点击对局中的武将信息可查看装备、判定区与技能。'}}</p>
    <button v-if="canPick&&identity" class="secondary" @click="fixedPractice=false;modal=''">演练开局随机五选一</button>
  </template>
  <div v-else class="guide handbook">
    <h3>身份局 · 先试 5 人</h3>
    <p>身份局开启自选时，先随机分配身份。主公从五名武将中确认一名，其他玩家看到主公的武将后各自三选一。好友房每阶段限时 30 秒，超时从本人候选中随机选取。若其他人先选了同一名武将，系统会补发一名。全员确认后发手牌。</p>
    <p>先看自己的身份和目标。点「杀」后选亮起的武将，再点出牌。受击时点「闪」响应。点击武将查看装备、技能与距离。长按手牌可看详情，选中目标可预览杀和火攻的伤害。对局菜单可打开战斗音效和本机技能播报。点「结束出牌」后按当前体力弃牌。</p>
    <p>每人起手 4 张，出阵摸 2 张。演练首席预置杀、闪、无中生有和无懈可击，正常摸牌时前两张为借刀杀人和诸葛连弩。联机随机发牌。借刀杀人需先指定装备了武器的他人，再选他能攻击的对象。</p>
    <details><summary>火攻、铁索与区域选牌</summary>
      <p>点选火攻或铁索连环，再点自己的武将牌即可选自己。使用火攻后还需有手牌可展示，可弃置刚展示的牌。铁索连环可另选一人，也可单独重铸。</p>
      <p>顺手牵羊和过河拆桥生效后，选择一张牌再确认。手牌洗匀后只显示牌背，装备和判定区可以直接看牌面。</p>
    </details>
    <details open><summary>五谷丰登与无懈可击</summary>
      <p>亮出与存活人数相同的牌。从使用者开始，每人依次选一张，点选后确认收入手牌。头像标记已取走的牌。无懈可击只抵消当前角色的这次选择，再次反制可恢复。最后剩牌进入弃牌堆。</p>
      <p>本次跳过只放弃当前询问。本轮跳过会保留你的无懈可击，本轮后续锦囊和反制都不再询问你。右上角轮次变化后自动恢复，其他卡牌照常响应。</p>
      <button v-if="canPick" class="secondary previewHarvest" @click="practice(true)">演练五谷丰登</button>
    </details>
    <details><summary>军争与濒死结算</summary>
      <p>铁索连环可选择一至两名角色，也可以点「重铸」弃牌摸一张。濒死时从当前回合角色起依次求桃，恢复到 1 体力才算脱险。身份局击杀反贼摸三张，主公误杀忠臣弃掉全部手牌和装备，保留判定区。</p>
    </details>
    <details><summary>人机难度与国战配将</summary>
      <p>对局人数里可以选择难度。简单人机偏好直接进攻，普通会搭配属性杀和铁索，困难会优先保留急救用牌、攻击低体力目标，留好关键反制。各难度只能看到本席手牌和公开信息。</p>
      <p>国战每个势力先分一席，额外名额随机分配。八人局每势力两席。群雄专属副将袁绍拥有聚众，结束阶段手牌少于两张时可摸一张。</p>
    </details>
    <details><summary>本版配比、补充规则与时限</summary>
      <p>按所提供手册收录标准包与军争篇内容，牌堆数量及花色为自配。5、8 人按手册分配身份。其余 4 人以上身份局设主公 1 人，反贼为人数的一半向下取整，5 人起有 1 名内奸，其余为忠臣。2 人单挑，3 人斗地主，4～8 人可切换双将国战。后三者是简化玩法，具体规则见人数设置。</p>
      <p>联机出牌、弃牌或观星每次 40 秒，其余选择 15 秒。超时结束出牌、放弃响应或自动完成必选项。演练不限时。超过 240 个角色回合判为和局。</p>
    </details>
    <details v-for="[name,lines] of reference" :key="name"><summary>{{name}}</summary><p v-for="l in lines" :key="l">{{l}}</p></details>
    <details class="projectNotices"><summary>开源许可与免责声明</summary>
      <p>本游戏为非官方自制版。原创代码采用 MIT 许可，允许商用、修改和闭源使用。复制或分发代码或其实质性部分时，请保留版权声明和许可声明。</p>
      <p>品牌、美术素材和第三方内容需另行核实使用权限。软件按现状提供，免责范围以适用法律为限。</p>
      <nav aria-label="许可文件">
        <a href="/LICENSE.txt" target="_blank" rel="noopener">MIT 许可原文</a>
        <a href="/NOTICE.txt" target="_blank" rel="noopener">完整免责声明</a>
        <a href="/MaShanZheng-LICENSE.txt" target="_blank" rel="noopener">字体许可</a>
        <a v-if="built" href="/THIRD-PARTY-LICENSES.txt" target="_blank" rel="noopener">前端依赖许可</a>
      </nav>
    </details>
    <h3>卡牌图鉴 · 42 种</h3>
  </div>
  <div class="previewBar">
    <select aria-label="选择演示特效" :value="preview" @change="show(($event.target as HTMLSelectElement).value)">
      <option value="" disabled>{{roster?'武将技能':'卡牌'}}特效</option>
      <option v-for="n in demos" :value="n" :key="n">{{n}}</option>
    </select>
    <button @click="show(preview||demos[0])">{{preview?'再次播放':'播放特效'}}</button>
    <button v-if="preview" @click="preview=''">收起</button>
  </div>
  <div v-if="preview" class="showFx" :key="revision">
    <div v-if="roster" class="exampleHero"><GeneralFace :id="previewHero"/><b>{{heroes[previewHero].name}} · {{preview}}</b></div>
    <div v-else class="exampleCard"><PaperCard :label="preview" :cid="pack.findIndex(c=>c.name===preview)"/></div>
    <CardFX preview :events="[{name:preview,by:0,targets:[],seq:revision}]" :seats="[{x:153,y:48,w:134,h:130}]" :width="440" :height="224" :alive="[true]"/>
  </div>
  <input v-model="query" class="bookSearch" :placeholder="roster?'查找武将或技能':'查找牌名或效果'" aria-label="搜索手册"/>
  <div class="bookTabs"><button v-for="name in roster?['全部','魏','蜀','吴','群']:['全部','基本牌','锦囊','装备']" :key="name" :class="{chosen:tab===name}" @click="tab=name">{{name}}</button></div>
  <div v-if="roster" class="rosterBook">
    <button v-for="h in list" :key="h.i" :class="{chosen:canPick&&general===h.i}" @click="pick(h.i)">
      <GeneralFace :id="h.i"/><span><b>{{h.name}}</b>　{{h.team}} · {{h.hp}} 体力
      <small v-for="[n,detail] of h.skills" :key="n"><em>{{n}}</em>　{{detail}}</small></span>
    </button>
  </div>
  <div v-else class="cardBook"><section v-for="[n,c] of cards" :key="n"><b>{{n}}</b>　{{c.type}}<div>{{c.text}}</div></section></div>
  <p v-if="!(roster?list:cards).length">未找到匹配条目</p>
</template>

<style>
.projectNotices nav{display:flex;flex-wrap:wrap;gap:0 1em}
.projectNotices a{color:var(--gold);line-height:2.6;text-underline-offset:3px}
.previewBar{display:flex;align-items:center;gap:8px;margin:12px 0}
.previewBar select,.previewBar button{background:#161c1e;border:1px solid #af9865aa;border-radius:4px;color:var(--gold);font:14px var(--serif);height:37px;min-height:37px;padding:0 .74em}
.previewBar select{flex:auto;min-width:0}
.showFx{position:relative;margin:0 auto 12px;width:min(100%,440px);border-radius:7px;aspect-ratio:440/224;display:grid;place-items:center;background:linear-gradient(#04121d66,#06151f33),url(/river.webp) center/cover;overflow:hidden;border:1px solid var(--hair)}
.exampleCard{width:21%;aspect-ratio:1/1.36}
.exampleHero{text-align:center}
.exampleHero .generalFace{width:min(18vw,88px);margin:0 auto 10px}
.exampleHero b{font:20px var(--brush);color:#fff1b1;text-shadow:0 2px 2px black}
</style>
