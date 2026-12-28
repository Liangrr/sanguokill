<script setup lang="ts">
import {MessageCircle} from 'lucide-vue-next'
import {chat} from './session'
</script>
<template>
  <button type="button" class="chatButton" aria-haspopup="dialog" aria-label="房间聊天" :title="chat.unread?'未读 '+chat.unread+' 条':'房间聊天'" @click="chat.opened=true">
    <MessageCircle/><span>聊天</span>
    <b v-if="chat.unread" class="chatUnread" aria-live="polite">{{chat.unread>99?'99+':chat.unread}}</b>
  </button>
</template>
<style scoped>
.chatButton{position:relative}
.chatUnread{position:absolute;top:-7px;right:-6px;min-width:17px;padding:0 4px;line-height:16px;font:600 11px/16px system-ui;letter-spacing:0;border:1px solid #ffc7a2;border-radius:20px;background:#b53024;color:#fff9ed;text-shadow:none;box-shadow:0 2px 5px #1207077a;pointer-events:none}
@media(min-width:360px) and (max-width:520px){.bar .chatButton span{display:none}.bar .chatButton{min-width:24px}}
</style>
