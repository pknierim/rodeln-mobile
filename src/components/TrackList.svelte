<script lang="ts">
  import Icon from './Icon.svelte';
  import FilterChips from './FilterChips.svelte';
  import FreshCard from './FreshCard.svelte';
  import TrackRow from './TrackRow.svelte';
  import { app, locate, mapApi } from '../lib/state.svelte';

  let { searchEl = $bindable() }: { searchEl?: HTMLInputElement } = $props();

  const PAGE = 40;
  let shown = $state(PAGE);
  // the rows are below the fold while the sheet is collapsed: build them once the page is idle
  let rowsReady = $state(false);
  $effect(() => {
    if (app.detent !== 'peek') rowsReady = true;
  });
  $effect(() => {
    if (app.loading || rowsReady) return;
    const done = () => (rowsReady = true);
    const id = 'requestIdleCallback' in window ? requestIdleCallback(done, { timeout: 4000 }) : setTimeout(done, 1500);
    return () => ('cancelIdleCallback' in window ? cancelIdleCallback(id as number) : clearTimeout(id as number));
  });
  $effect(() => {
    void app.filtered;
    shown = PAGE;
  });

  const updated = $derived(
    app.cond ? new Date(app.cond.generated).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' }) : null,
  );

  async function useLocation() {
    await locate();
    if (app.user) mapApi.flyTo?.(app.user, 10.5);
  }
</script>

<div class="flex flex-col pb-[calc(env(safe-area-inset-bottom)+24px)]">
  <div data-drag class="flex touch-none items-end justify-between gap-3 px-5 pt-1">
    <div class="min-w-0">
      <h1 class="text-[22px] leading-tight font-extrabold tracking-[-0.02em]">{app.user ? 'In deiner Nähe' : 'Rodelbahnen'}</h1>
      <p class="mt-0.5 truncate text-[13px] font-medium text-ink-2">
        {#if app.loading}
          Lade Bahnen …
        {:else}
          {app.reportCount} aktuelle Berichte · {app.tracks.length} Bahnen
        {/if}
      </p>
    </div>
    {#if !app.user}
      <button
        class="press flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-chip px-3.5 text-sm font-semibold text-ink"
        onclick={useLocation}
        disabled={app.locating}
      >
        <Icon name="locate" size={15} fill="currentColor" stroke={0} />
        {app.locating ? 'Suche …' : 'Standort'}
      </button>
    {:else}
      <button class="press shrink-0 py-2.5 pl-4 text-[15px] font-semibold text-accent" onclick={() => (app.detent = app.detent === 'full' ? 'half' : 'full')}>
        {app.detent === 'full' ? 'Weniger' : 'Alle'}
      </button>
    {/if}
  </div>

  {#if app.loading}
    <div class="flex gap-3 overflow-hidden px-5 pt-3.5 pb-2" aria-hidden="true">
      {#each [0, 1] as i (i)}<div class="skeleton h-[112px] w-[236px] shrink-0 rounded-[20px]"></div>{/each}
    </div>
  {:else if app.fresh.length}
    <div class="no-scrollbar flex snap-x gap-3 overflow-x-auto scroll-px-5 px-5 pt-3.5 pb-2" aria-label="Frische Berichte in der Nähe">
      {#each app.fresh as row (row.t.id)}<FreshCard {row} />{/each}
    </div>
  {:else}
    <p class="mx-5 mt-3.5 rounded-2xl bg-card p-4 text-sm text-ink-2">
      Derzeit keine frischen Berichte in der Umgebung. Bahnen ohne Bericht können trotzdem befahrbar sein – im Zweifel bei der Hütte nachfragen.
    </p>
  {/if}

  {#if app.locError}<p class="mx-5 mt-2 text-[13px] font-medium text-ink-2">{app.locError}</p>{/if}

  <label class="relative mx-5 mt-4 flex h-12 items-center gap-2.5 rounded-[15px] bg-chip px-3.5">
    <Icon name="search" size={19} stroke={2.2} class="text-ink-2" />
    <span class="sr-only">Rodelbahn suchen</span>
    <input
      bind:this={searchEl}
      bind:value={app.q}
      type="search"
      enterkeyhint="search"
      autocomplete="off"
      placeholder="Bahn, Ort oder Hütte suchen"
      class="min-w-0 flex-1 bg-transparent text-base font-medium text-ink outline-none placeholder:text-ink-3"
      onfocus={() => (app.detent = 'full')}
    />
    {#if app.q}
      <button class="grid size-8 place-items-center rounded-full text-ink-2" aria-label="Suche löschen" onclick={() => (app.q = '')}>
        <Icon name="close" size={16} stroke={2.4} />
      </button>
    {/if}
  </label>

  <div class="mt-3"><FilterChips showRegion /></div>

  <div class="flex items-center justify-between px-5 pt-3 pb-2">
    <span class="text-[13px] font-semibold text-ink-2" aria-live="polite">
      {app.filtered.length}
      {app.filtered.length === 1 ? 'Bahn' : 'Bahnen'} · nach Entfernung von {app.originLabel}
    </span>
    {#if app.activeFilters}
      <button class="py-1.5 pl-3 text-[13px] font-semibold text-accent" onclick={app.resetFilters}>Zurücksetzen</button>
    {/if}
  </div>

  <div class="flex flex-col gap-2.5 px-4">
    {#if app.loading || !rowsReady}
      {#each [0, 1, 2, 3] as i (i)}<div class="skeleton h-[90px] rounded-[20px]" aria-hidden="true"></div>{/each}
    {:else if app.error}
      <p class="rounded-2xl bg-card p-5 text-center text-[15px] font-medium text-ink-2">{app.error}</p>
    {:else if app.filtered.length === 0}
      <div class="px-6 py-10 text-center text-[15px] font-medium text-ink-2">
        Keine Bahn passt zu Suche und Filtern.
        <button class="press mx-auto mt-3.5 block h-11 rounded-full bg-chip px-5 font-semibold text-ink" onclick={app.resetFilters}>Filter zurücksetzen</button>
      </div>
    {:else}
      {#each app.filtered.slice(0, shown) as row (row.t.id)}<TrackRow {row} />{/each}
      {#if shown < app.filtered.length}
        <button class="press mx-auto mt-1 h-11 rounded-full bg-chip px-5 text-[15px] font-semibold text-ink" onclick={() => (shown += PAGE)}>
          Weitere {Math.min(PAGE, app.filtered.length - shown)} Bahnen
        </button>
      {/if}
    {/if}
  </div>

  <p class="mx-5 mt-6 text-xs leading-relaxed text-ink-3">
    Daten und Bahnberichte von <a class="font-semibold text-ink-2 underline" href="https://www.winterrodeln.org" target="_blank" rel="noopener">winterrodeln.org</a>
    (GNU-Lizenz für freie Dokumentation).{#if updated}
      Berichte aktualisiert um {updated} Uhr.{/if}
  </p>
</div>
