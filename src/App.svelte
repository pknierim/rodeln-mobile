<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import Sheet from './components/Sheet.svelte';
  import TrackList from './components/TrackList.svelte';
  import TrackDetail from './components/TrackDetail.svelte';
  import MapOverlay from './components/MapOverlay.svelte';
  import { app, autoLocate, loadData, refreshConditions, type Detent } from './lib/state.svelte';

  let searchEl = $state<HTMLInputElement | undefined>();
  // MapLibre is the heaviest dependency: fetch it only after the track data, so the list paints first
  let mapModule = $state<Promise<typeof import('./components/MapView.svelte')> | null>(null);

  let listDetent: Detent = 'peek';
  let wasSelected = false;
  $effect(() => {
    const sel = !!app.selected;
    untrack(() => {
      if (sel && !wasSelected) {
        listDetent = app.detent;
        if (app.detent === 'peek') app.detent = 'half';
      } else if (!sel && wasSelected) {
        app.detent = listDetent;
      }
      wasSelected = sel;
    });
  });

  // unknown deep link (e.g. renamed track): go home
  $effect(() => {
    if (!app.loading && app.route.slug && !app.selected && app.tracks.length) {
      history.replaceState(null, '', '#/');
      app.route = { slug: null };
    }
  });

  async function openSearch() {
    app.detent = 'full';
    await tick();
    setTimeout(() => searchEl?.focus(), 380);
  }

  onMount(() => {
    void loadData().finally(() => (mapModule = import('./components/MapView.svelte')));
    void autoLocate();
    let last = Date.now();
    const refresh = () => {
      if (document.visibilityState === 'visible' && Date.now() - last > 10 * 60 * 1000) {
        last = Date.now();
        void refreshConditions();
      }
    };
    const timer = setInterval(refresh, 60 * 1000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  });
</script>

<main class="fixed inset-0 overflow-hidden bg-[linear-gradient(180deg,#dce8f4,#eef3f8)] dark:bg-[linear-gradient(180deg,#0a1426,#0d192c)]">
  {#if mapModule}
    {#await mapModule then mod}
      <mod.default />
    {/await}
  {/if}
  <MapOverlay onsearch={openSearch} />
  <Sheet label={app.selected ? app.selected.name : 'Rodelbahnen in deiner Nähe'}>
    {#if app.selected}
      {#key app.selected.id}<TrackDetail track={app.selected} />{/key}
    {:else}
      <TrackList bind:searchEl />
    {/if}
  </Sheet>
</main>
