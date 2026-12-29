import {preferencesStore} from './browserStorage'
import {ref,watch} from 'vue'
import {allHeroIds,readPool} from '../shared/pool'
import type {HeroPool} from '../shared/pool'
import {size,roster,allowHeroPick,applyPool,difficulty,levels,variant,toast} from './session'
function stored(key:string):unknown[]{
  try{const saved=JSON.parse(preferencesStore.getItem(key)||'[]');return Array.isArray(saved)?saved:[]}
  catch{return []}
}
export const favorites=ref(stored('favoriteHeroes').filter((v):v is number=>typeof v==='number'&&allHeroIds.includes(v)))
export function favorite(id:number){
  favorites.value=favorites.value.includes(id)?favorites.value.filter(v=>v!==id):[...favorites.value,id]
}
watch(favorites,list=>preferencesStore.setItem('favoriteHeroes',JSON.stringify(list)))
type Preset={label:string,n:number,level:keyof typeof levels,manual:boolean,roster:HeroPool,mode:'classic'|'nation'}
function checked(raw:unknown):Preset[]{
  const t=raw as Preset
  if(!t||typeof t.label!=='string'||!Number.isInteger(t.n)||t.n<2||t.n>12||
    typeof t.manual!=='boolean'||!Object.hasOwn(levels,t.level)||!['classic','nation'].includes(t.mode)||
    t.mode==='nation'&&(t.n<4||t.n>8))return []
  try{return [{...t,roster:readPool(t.roster,t.mode==='nation'?2:t.n)}]}catch{return []}
}
export const templates=ref(stored('battlePresets').flatMap(checked))
watch(templates,v=>preferencesStore.setItem('battlePresets',JSON.stringify(v)),{deep:true})
export function saveTemplate(label:string){
  label=label.trim()
  if(!label||templates.value.some(t=>t.label===label))return toast('请输入未使用的模板名称')
  try{
    templates.value.push({label,n:size.value,level:difficulty.value,manual:allowHeroPick.value,mode:variant.value,
      roster:readPool(roster.value,variant.value==='nation'?2:size.value)})
    toast('已保存房间模板')
  }catch(e){toast((e as Error).message)}
}
export function loadTemplate(t:Preset){
  size.value=t.n;variant.value=t.mode;difficulty.value=t.level;allowHeroPick.value=t.manual
  applyPool(readPool(t.roster,2));toast('已套用「'+t.label+'」')
}
