<script lang="ts">
  import { scale } from 'svelte/transition';
  import Icon from './Icon.svelte';
  import FilterChips from './FilterChips.svelte';
  import { app, closeTrack, locate, mapApi, type StyleId } from '../lib/state.svelte';

  let { onsearch }: { onsearch: () => void } = $props();
  let menu = $state(false);

  const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const current = $derived<StyleId>(app.style ?? (systemDark ? 'dark' : 'winter'));
  const STYLES: { id: StyleId; label: string; swatch: string }[] = [
    { id: 'winter', label: 'Winter', swatch: 'linear-gradient(135deg,#ffffff 0%,#dbe7f2 55%,#9db8d3 100%)' },
    { id: 'satellite', label: 'Satellit', swatch: 'linear-gradient(135deg,#f2f4f6 0%,#56705c 45%,#2c3d31 100%)' },
    { id: 'dark', label: 'Dunkel', swatch: 'linear-gradient(135deg,#2a3b57 0%,#13213a 55%,#0b1628 100%)' },
  ];
  const hidden = $derived(app.detent === 'full');
  // bearing in (-180, 180]; the compass shows only while the map is rotated
  const bearing = $derived(((((app.bearing + 180) % 360) + 360) % 360) - 180);
  const rotated = $derived(Math.abs(bearing) > 0.5);
  const heading = $derived(Math.round((360 - bearing) % 360));

  async function locateMe() {
    await locate();
    if (app.user) mapApi.flyTo?.(app.user, 11);
  }
</script>

{#if !hidden}
  <div class="pointer-events-none fixed inset-x-0 top-0 z-10 flex flex-col gap-2.5 pt-[calc(env(safe-area-inset-top)+10px)]">
    {#if app.selected}
      <div class="flex px-4">
        <button class="glass press pointer-events-auto grid size-11 place-items-center rounded-full text-ink" aria-label="Zurück zur Liste" onclick={closeTrack}>
          <Icon name="back" size={20} stroke={2.4} />
        </button>
      </div>
    {:else}
      <div class="pointer-events-auto flex gap-2.5 px-4">
        <button
          class="glass press flex h-[52px] min-w-0 flex-1 items-center gap-2.5 rounded-[18px] px-4 text-left text-base font-medium text-ink-2"
          onclick={onsearch}
        >
          <Icon name="search" size={20} stroke={2.2} class="text-ink" />
          <span class="truncate">{app.q || 'Rodelbahn, Ort oder Hütte'}</span>
        </button>
        <button
          class="glass press grid size-[52px] shrink-0 place-items-center rounded-[18px] text-ink"
          aria-label="Nur Favoriten zeigen"
          aria-pressed={app.filters.fav}
          onclick={() => app.toggleFilter('fav')}
        >
          <Icon name="heart" size={22} fill={app.filters.fav ? '#E5484D' : 'none'} class={app.filters.fav ? 'text-[#E5484D]' : ''} />
        </button>
      </div>
      <div class="pointer-events-auto"><FilterChips glass /></div>
    {/if}
    {#if !app.online}
      <p class="glass mx-auto rounded-full px-3.5 py-1.5 text-[13px] font-semibold text-ink-2" role="status">Offline – gespeicherte Daten</p>
    {/if}
  </div>

  <div class="fixed right-4 z-10 flex flex-col gap-2.5" style="top: calc(env(safe-area-inset-top) + {app.selected ? 66 : 126}px)">
    <div class="glass flex flex-col overflow-hidden rounded-2xl">
      <button class="grid size-12 place-items-center text-ink" aria-label="Kartenstil wählen" aria-expanded={menu} onclick={() => (menu = !menu)}>
        <Icon name="layers" size={22} />
      </button>
      <div class="mx-2.5 h-px bg-hair-2"></div>
      <button
        class="grid size-12 place-items-center text-sm font-extrabold {app.terrain ? 'text-accent' : 'text-ink'}"
        aria-label="3D-Gelände"
        aria-pressed={app.terrain}
        onclick={() => (app.terrain = !app.terrain)}
      >
        3D
      </button>
      <div class="mx-2.5 h-px bg-hair-2"></div>
      <button class="grid size-12 place-items-center text-accent" aria-label="Auf meinen Standort zentrieren" onclick={locateMe} disabled={app.locating}>
        <Icon name="locate" size={21} fill="currentColor" stroke={0} class={app.locating ? 'animate-pulse' : ''} />
      </button>
    </div>
    {#if rotated}
      <button
        transition:scale={{ duration: 180, start: 0.6 }}
        class="glass press grid size-12 place-items-center rounded-full"
        aria-label="Karte nach Norden ausrichten (derzeit {heading}° gedreht)"
        title="Nach Norden ausrichten"
        onclick={() => mapApi.resetNorth?.()}
      >
        <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
          <circle cx="17" cy="17" r="15.5" fill="none" stroke="var(--hair-2)" stroke-width="1" />
          <g style="transform: rotate({-bearing}deg); transform-origin: 17px 17px">
            <path d="M17 4.5 L21 17 H13 Z" fill="#D93448" />
            <path d="M17 29.5 L21 17 H13 Z" fill="var(--ink-3)" />
            <circle cx="17" cy="17" r="1.8" fill="var(--sheet)" />
          </g>
        </svg>
      </button>
    {/if}
  </div>

  {#if menu}
    <div
      role="group"
      aria-label="Kartenstil"
      class="fixed right-[76px] z-20 w-[244px] rounded-[20px] border border-[var(--glass-border)] bg-[var(--glass-strong)] p-3 shadow-[var(--float-shadow)] backdrop-blur-xl"
      style="top: calc(env(safe-area-inset-top) + {app.selected ? 66 : 126}px)"
    >
      <p class="px-0.5 pb-2.5 text-[13px] font-bold text-ink-2">Kartenstil</p>
      <div class="grid grid-cols-3 gap-2">
        {#each STYLES as st (st.id)}
          <button
            class="press flex flex-col items-center gap-1.5 text-xs font-semibold text-ink"
            aria-pressed={current === st.id}
            onclick={() => {
              app.style = st.id === (systemDark ? 'dark' : 'winter') ? null : st.id;
              menu = false;
            }}
          >
            <span class="size-16 rounded-[14px] border-[2.5px] {current === st.id ? 'border-accent' : 'border-transparent'}" style="background:{st.swatch}"></span>
            {st.label}
          </button>
        {/each}
      </div>
    </div>
  {/if}
{/if}
