<script lang="ts">
  import Icon from './Icon.svelte';
  import { COND, type Status } from '../lib/conditions';

  let { s, showWhen = true }: { s: Status; showWhen?: boolean } = $props();
</script>

<span
  class="cond-{s.c} inline-flex h-[26px] max-w-full items-center gap-1.5 rounded-full bg-[var(--soft)] pr-2.5 pl-[7px] text-[13px] font-bold whitespace-nowrap text-[var(--text)]"
  class:opacity-70={s.stale}
>
  <Icon d={COND[s.c].icon} size={15} stroke={2.6} />
  {COND[s.c].label}
  {#if showWhen && s.when}<span class="truncate font-medium">· {s.when}</span>{/if}
</span>
