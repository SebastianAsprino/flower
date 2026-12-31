<script lang="ts">
	import "./app.css";
	import type { LayoutProps } from "./$types";

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<script
		src="https://rybbit.asprino.dev/api/script.js?siteId=95a4182645cc"
		defer
	></script>
	<script
		defer
		src="https://umami.asprino.dev/script.js"
		data-website-id="231e268c-659d-4fc3-8d7c-d56088e612a3"
	></script><script
		defer
		src="https://umami.asprino.dev/recorder.js"
		data-website-id="231e268c-659d-4fc3-8d7c-d56088e612a3"
	></script>
</svelte:head>

{@render children()}
