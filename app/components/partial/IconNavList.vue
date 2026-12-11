<script setup lang="ts">
import type { NavItem } from '~/types/nav'

defineProps<{
	list: NavItem[]
}>()
</script>

<template>
<menu>
	<li v-for="{ text, icon, url } in list" :key="text">
		<UtilLink
			v-tip="text"
			:to="url"
			:aria-label="text"
		>
			<Icon :name="icon" />
		</UtilLink>
	</li>
</menu>
</template>

<style scoped>
menu {
	display: flex;
	justify-content: center;
	gap: 0.25em;

	a {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 2.5em;
		min-height: 2.5em;
		padding: 0.5em;
		border-radius: 2em;
		transition: background-color 0.2s;

		&:hover {
			background-color: var(--c-bg-soft);
		}

		.iconify {
			display: block;
		}
	}
}
</style>
