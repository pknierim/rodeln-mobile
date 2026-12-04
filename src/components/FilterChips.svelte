<script lang="ts">
  import Icon from './Icon.svelte';
  import { app, FILTERS } from '../lib/state.svelte';

  let { glass = false, showRegion = false }: { glass?: boolean; showRegion?: boolean } = $props();
</script>

<div class="no-scrollbar flex gap-2 overflow-x-auto px-4 py-0.5" role="group" aria-label="Filter">
  {#if showRegion}
    <label
      class="press relative flex h-[38px] shrink-0 items-center gap-1.5 rounded-full border pr-3 pl-3.5 text-sm font-semibold"
      class:border-hair-2={!app.region}
      class:bg-card={!app.region}
      class:text-ink={!app.region}
      class:border-chip-on={!!app.region}
      class:bg-chip-on={!!app.region}
      class:text-chip-on-ink={!!app.region}
    >
      <span>{app.region ?? 'Alle Regionen'}</span>
      <Icon name="chevronDown" size={15} stroke={2.4} />
      <select
        class="absolute inset-0 cursor-pointer opacity-0"
        aria-label="Region"
        value={app.region ?? ''}
        onchange={(e) => (app.region = (e.currentTarget as HTMLSelectElement).value || null)}
      >
        <option value="">Alle Regionen</option>
        {#each app.regions as r (r)}<option value={r}>{r}</option>{/each}
      </select>
    </label>
  {/if}
  {#each FILTERS as f (f.key)}
    {@const on = app.filters[f.key]}
    <button
      aria-pressed={on}
      onclick={() => app.toggleFilter(f.key)}
      class="press flex h-[38px] shrink-0 items-center gap-[7px] rounded-full border px-3.5 text-sm font-semibold {on
        ? 'border-chip-on bg-chip-on text-chip-on-ink'
        : glass
          ? 'chip-float text-ink'
          : 'border-hair-2 bg-card text-ink'}"
    >
      <Icon name={f.icon} size={17} />
      {f.label}
    </button>
  {/each}
</div>
