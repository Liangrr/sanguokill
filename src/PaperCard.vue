<script setup lang="ts">
import {computed} from 'vue'
import {catalog} from '../shared/book.ts'
import {card,pack,face} from '../shared/classic.ts'
const p=defineProps<{cid?:number,label?:string,number?:number}>()
const name=computed(()=>p.label||card(p.cid??-1))
const type=computed(()=>catalog[name.value]?.type??'技能')
const tiles:Record<string,number>={
  杀:0,闪:1,桃:2,酒:3,火杀:4,雷杀:5,无中生有:6,借刀杀人:7,诸葛连弩:8,过河拆桥:9,顺手牵羊:10,决斗:11,
  南蛮入侵:12,万箭齐发:13,桃园结义:14,五谷丰登:15,无懈可击:16,铁索连环:17,乐不思蜀:18,兵粮寸断:19,
  火攻:4,闪电:5,贯石斧:23,麒麟弓:8,方天画戟:7,丈八蛇矛:7,青龙偃月刀:7,朱雀羽扇:6
}
const art=computed(()=>{
  const t=type.value
  const i=tiles[name.value]??(t==='武器'?20:t==='防具'?21:t.endsWith('马')?22:6)
  return {backgroundPosition:i%6*20+'% '+Math.floor(i/6)*100/3+'%'}
})
const suit=computed(()=>pack[p.cid??-1])
const caption=computed(()=>type.value.replace('普通','').replace('延时锦囊','延时')+(type.value==='武器'?' '+catalog[name.value].range:''))
</script>
<template>
  <span class="rice" :class="{ruby:suit?.red,plain:!suit}" :data-length="name.length">
    <i v-if="suit" class="pip">{{face(cid!).slice(1)}}<em>{{suit.suit}}</em></i>
    <strong>{{name}}</strong>
    <small v-if="type!=='基本牌'">{{caption}}</small>
    <i class="ink" :style="art"/>
    <em v-if="number" class="cardOrder">{{number}}</em>
  </span>
</template>
