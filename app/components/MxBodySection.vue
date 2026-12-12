<script setup lang="ts">
import type { MDCRoot } from '@nuxtjs/mdc'
import MDCRenderer from '@nuxtjs/mdc/runtime/components/MDCRenderer.vue'
import { contentComponentsFor } from '~/utils/content-components'

const props = defineProps<{ body: MDCRoot }>()
const components = computed(() => contentComponentsFor(props.body))
</script>

<template>
<!-- 不增加包装元素，保持标题、段落锚点和正文直接子元素的样式。 -->
<MDCRenderer :body :tag="false" :components />
</template>
