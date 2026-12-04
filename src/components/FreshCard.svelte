<script lang="ts">
  import CondChip from './CondChip.svelte';
  import { distance, duration, length } from '../lib/format';
  import type { Row } from '../lib/state.svelte';

  let { row }: { row: Row } = $props();
</script>

<a
  href="#/bahn/{row.t.slug}"
  class="press flex w-[236px] shrink-0 snap-start flex-col gap-2 rounded-[20px] border border-hair bg-card p-3.5 text-ink no-underline shadow-[0_2px_10px_rgb(11_22_40/0.06)]"
>
  <CondChip s={row.s} />
  <span class="truncate text-[17px] font-bold tracking-[-0.015em]">{row.t.name}</span>
  <span class="truncate text-[13px] font-medium text-ink-2">{distance(row.km)} · {length(row.t.len)} lang · {duration(row.t.walk)}</span>
</a>
