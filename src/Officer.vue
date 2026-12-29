<script setup lang="ts">
import {computed} from 'vue'
import {Link2,Swords,Shield,ChevronsRight,Hourglass} from 'lucide-vue-next'
import {officers as heroes} from '../shared/book.ts'
import {portraitStyle} from './portraits'
import {card,kind,face,delayed} from '../shared/classic.ts'
import type {ClassicView} from '../shared/classic.ts'
const p=defineProps<{u:ClassicView['ps'][number],me?:boolean,selection:number,mark?:string,diff?:number,moveKey:number,showDist?:boolean}>()
const h=computed(()=>heroes[p.u.hero])
const role=computed(()=>p.u.role||p.mark||'？')
const pos=computed(()=>portraitStyle(p.u.hero))
</script>
<template>
  <span class="portraitPanel" :class="{'lowHP':u.hp<=2,'lastHP':u.hp<=1}">
    <span class="heroArt" :style="pos"/>
    <span class="surname" :data-team="h.team"><i>{{h.team}}</i><b>{{h.name}}</b></span>
    <span class="hpJade" :aria-label="u.hp+' / '+u.max+' 体力'"><i v-for="x in u.max" :key="x" :class="{charged:x<=u.hp}"/></span>
    <span class="roleMedallion" :class="{assumed:!u.role&&mark}" :data-role="role">{{role[0]}}</span>
    <span v-if="u.flipped||Object.keys(u.marks??{}).length" class="heroMarks">
      <i v-if="u.flipped">翻面</i><i v-for="(value,key) of u.marks" :key="key">{{key}}{{['大雾','狂风'].includes(key)?'':value}}</i>
    </span>
    <span v-if="u.linked" class="iron"><Link2/></span>
    <span v-if="u.delay.length" class="late"><i v-for="c in u.delay" :key="c"><Hourglass/>{{delayed(u,c)[0]}}</i></span>
    <span v-if="u.gear.length||u.second!=null" class="fitted">
      <i v-if="u.second!=null" class="deputy">副 · {{heroes[u.second].name}}</i>
      <i v-for="c in u.gear.filter(id=>!kind(id).endsWith('马'))" :key="c">
        <Swords v-if="kind(c)==='武器'"/><Shield v-else/>{{card(c)}}
      </i>
      <i v-if="u.gear.some(id=>kind(id).endsWith('马'))"><ChevronsRight/><template v-for="c in u.gear.filter(id=>kind(id).endsWith('马'))" :key="c">{{kind(c)==='防御马'?'+1':'−1'}}{{face(c)[0]}} </template></i>
    </span>
    <span v-if="showDist&&!me&&!u.dead" class="distBadge">距 {{u.dist}}</span>
    <span class="handNum">{{u.count}}</span>
    <span v-if="u.dead" class="deathMark">{{u.role||'阵亡'}}</span>
    <span v-if="selection>0" class="chosenNumber">{{selection}}</span>
    <strong v-if="diff" :key="moveKey" class="hpPop" :class="{plus:diff>0}">{{diff>0?'+':''}}{{diff}}</strong>
  </span>
</template>
