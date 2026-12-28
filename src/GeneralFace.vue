<script setup lang="ts">
import {portraitStyle} from './portraits'
defineProps<{id:number}>()
</script>
<template><i class="generalFace" :style="portraitStyle(id,true)"></i></template>
