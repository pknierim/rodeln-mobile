<script lang="ts">
  import Icon from './Icon.svelte';
  import { COND } from '../lib/conditions';
  import { distance, duration, length } from '../lib/format';
  import { app, type Row } from '../lib/state.svelte';

  let { row }: { row: Row } = $props();
  const t = $derived(row.t);
  const s = $derived(row.s);
  const lift = $derived(t.lift.some((l) => l === 'Gondel' || l === 'Sessellift' || l === 'Sonstige'));
  const pt = $derived(t.pt != null && t.pt !== 'Nein' && t.pt !== 'Schlecht');
</script>

<a
  href="#/bahn/{t.slug}"
  class="press flex items-center gap-3.5 rounded-[20px] border border-hair bg-card p-3.5 text-ink no-underline shadow-[0_1px_3px_rgb(11_22_40/0.05)] active:bg-chip"
  aria-label="{t.name}, {distance(row.km)} entfernt, {COND[s.c].label}{s.when ? ', ' + s.when : ''}"
>
  <span class="cond-{s.c} grid size-[52px] shrink-0 place-items-center rounded-2xl bg-[var(--soft)] text-[var(--text)]" class:opacity-60={s.stale}>
    <Icon d={COND[s.c].icon} size={24} stroke={2.4} />
  </span>
  <span class="flex min-w-0 flex-1 flex-col gap-1">
    <span class="flex items-baseline gap-2">
      <span class="min-w-0 flex-1 truncate text-base font-bold tracking-[-0.015em]">{t.name}</span>
      {#if app.isFav(t.id)}<Icon name="heart" size={14} fill="#E5484D" stroke={0} label="Favorit" class="self-center" />{/if}
      <span class="shrink-0 text-[13px] font-semibold text-ink-2">{distance(row.km)}</span>
    </span>
    <span class="cond-{s.c} flex items-center gap-1.5 text-[13px] font-bold text-[var(--text)]">
      <span class:opacity-70={s.stale}>{COND[s.c].label}</span>
      {#if s.when}<span class="font-medium text-ink-2">· {s.when}</span>{/if}
    </span>
    <span class="flex items-center gap-2.5 text-[13px] font-medium text-ink-2">
      <span class="min-w-0 flex-1 truncate">{length(t.len)} lang · {duration(t.walk)} Aufstieg</span>
      <span class="flex gap-1.5 text-ink-3">
        {#if t.light === 'ja' || t.light === 'teilweise'}<Icon name="moon" size={16} stroke={2.2} label="Beleuchtet" />{/if}
        {#if lift}<Icon name="lift" size={16} stroke={2.2} label="Mit Lift" />{/if}
        {#if pt}<Icon name="bus" size={16} stroke={2.2} label="Mit Öffis erreichbar" />{/if}
      </span>
    </span>
  </span>
</a>
