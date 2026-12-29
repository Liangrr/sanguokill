import {preferencesStore} from './browserStorage'
import {computed,ref} from 'vue'

// Follow the OS by default. This preference only changes the landscape, not skill effects.
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const key='riverMotion'
const saved=preferencesStore.getItem(key)
export const moving=ref(saved===null ? !reduced.matches : saved==='on')
export const motionAction=computed(()=>moving.value?'关闭动态背景':'开启动态背景')
export function toggleMotion(){
  moving.value=!moving.value
  if(moving.value===!reduced.matches)preferencesStore.removeItem(key)
  else preferencesStore.setItem(key,moving.value?'on':'off')
}
function sync(){
  preferencesStore.removeItem(key)
  moving.value=!reduced.matches
}
reduced.addEventListener('change',sync)
if(import.meta.hot)import.meta.hot.dispose(()=>reduced.removeEventListener('change',sync))
