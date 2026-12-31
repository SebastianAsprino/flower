<script lang="ts">
  import Campo from '#lib/Campo.svelte';
  import { TITULO } from '#lib/config.ts';
</script>

<svelte:head>
  <title>{TITULO}</title>
  <meta name="description" content="Un campo de flores infinito hecho solo con código." />
</svelte:head>

<Campo />
