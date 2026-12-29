<script setup lang="ts">
defineProps<{enabled:boolean,identity:boolean,free?:boolean,managing?:boolean,disabled?:boolean}>()
defineEmits<{change:[enabled:boolean]}>()
</script>
<template>
  <button class="pickSwitch" type="button" role="switch" aria-label="允许自选武将"
    :aria-checked="enabled" :disabled="disabled" @click="$emit('change',!enabled)">
    <span>{{managing?'':'好友房 · '}}允许自选武将
      <small>{{!enabled?'开局时全员随机分配，房主也不例外。':free?(identity?'全池自选，主公先选，其他玩家随后确认。':'准备前全池自选，未选则随机分配。'):identity?'开局后主公最多五选一，其他人最多三选一。':'准备前最多三选一，未选则随机分配。'}}</small>
    </span>
    <span class="switchState" aria-hidden="true">{{enabled?'开':'关'}}<i/></span>
  </button>
</template>
<style scoped>
.pickSwitch{width:100%;justify-content:space-between;text-align:left;background:#06192388;border:1px solid var(--hair);border-radius:7px;padding:10px 12px;margin-top:16px;font-size:15px;color:var(--white)}
.pickSwitch small{display:block;font-size:12px;color:var(--faint);margin-top:3px}
.pickSwitch:disabled{opacity:.55}
.switchState{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--faint);flex:none}
.switchState i{display:block;width:40px;height:23px;padding:3px;border:1px solid currentColor;background:#091b24;border-radius:13px}
.switchState i::before{content:"";display:block;width:15px;height:15px;border-radius:50%;background:currentColor}
[aria-checked=true] .switchState{color:var(--gold)}
[aria-checked=true] i{background:#74552c}
[aria-checked=true] i::before{transform:translateX(17px)}
</style>
