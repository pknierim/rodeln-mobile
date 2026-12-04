<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { app, type Detent } from '../lib/state.svelte';

  let { children, label }: { children: Snippet; label: string } = $props();

  let vh = $state(window.innerHeight);
  let safeTop = $state(0);
  let safeBottom = $state(0);
  let dragH = $state<number | null>(null);
  let scroller: HTMLDivElement;

  const heights = $derived<Record<Detent, number>>({
    peek: 238 + safeBottom,
    half: Math.round(vh * 0.52),
    full: vh - safeTop - 8,
  });
  const order: Detent[] = ['peek', 'half', 'full'];
  const h = $derived(dragH ?? heights[app.detent]);
  const settled = $derived(heights[app.detent]);

  // only publish the settled height: a root CSS variable changed per drag frame restyles the whole page
  $effect(() => {
    app.sheetPx = settled;
    document.documentElement.style.setProperty('--sheet-h', `${Math.min(settled, heights.half)}px`);
  });

  // keep content scrolled to the top when collapsing
  $effect(() => {
    if (app.detent === 'peek' && scroller) scroller.scrollTop = 0;
  });

  onMount(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
    document.body.appendChild(probe);
    const cs = getComputedStyle(probe);
    safeTop = parseFloat(cs.paddingTop) || 0;
    safeBottom = parseFloat(cs.paddingBottom) || 0;
    probe.remove();
    const onResize = () => (vh = window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  });

  let startY = 0;
  let startH = 0;
  let lastY = 0;
  let lastT = 0;
  let velocity = 0;
  let moved = false;
  let pressing = false;

  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    startY = lastY = e.clientY;
    startH = h;
    lastT = e.timeStamp;
    velocity = 0;
    moved = false;
    pressing = true;
  }
  function move(e: PointerEvent) {
    if (!pressing) return;
    const dy = e.clientY - startY;
    if (!moved && Math.abs(dy) < 6) return;
    if (!moved) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); // capture only once it is a drag, so taps still click
    moved = true;
    const dt = Math.max(1, e.timeStamp - lastT);
    velocity = (e.clientY - lastY) / dt;
    lastY = e.clientY;
    lastT = e.timeStamp;
    dragH = Math.min(heights.full, Math.max(heights.peek * 0.7, startH - dy));
  }
  function up(e: PointerEvent) {
    pressing = false;
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    if (!moved || dragH == null) {
      dragH = null;
      return;
    }
    const cur = dragH;
    let next: Detent;
    if (Math.abs(velocity) > 0.45) {
      next =
        velocity < 0
          ? (order.find((d) => heights[d] > cur + 10) ?? 'full')
          : ([...order].reverse().find((d) => heights[d] < cur - 10) ?? 'peek');
    } else {
      next = order.reduce((a, b) => (Math.abs(heights[b] - cur) < Math.abs(heights[a] - cur) ? b : a));
    }
    dragH = null;
    app.detent = next;
  }

  function cycle() {
    app.detent = app.detent === 'peek' ? 'half' : app.detent === 'half' ? 'full' : 'peek';
  }
</script>

<section
  aria-label={label}
  class="fixed inset-x-0 bottom-0 z-20 flex flex-col rounded-t-[28px] bg-sheet shadow-[var(--sheet-shadow)] will-change-transform"
  class:transition-transform={dragH == null}
  style="height:{heights.full}px; transform: translateY({heights.full - h}px); transition-duration: 420ms; transition-timing-function: cubic-bezier(0.2, 0.85, 0.2, 1);"
>
  <div
    class="flex shrink-0 cursor-grab touch-none justify-center pt-2 pb-1 active:cursor-grabbing"
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    role="presentation"
  >
    <button
      class="flex h-6 w-20 items-start justify-center"
      aria-label={app.detent === 'full' ? 'Liste verkleinern' : 'Liste vergrößern'}
      onclick={(e) => {
        if (!moved) cycle();
        e.stopPropagation();
      }}
    >
      <span class="mt-1 h-[5px] w-[38px] rounded-full bg-[var(--grab)]"></span>
    </button>
  </div>
  <div
    bind:this={scroller}
    class="min-h-0 overflow-x-hidden overscroll-contain"
    class:overflow-y-auto={app.detent !== 'peek'}
    class:overflow-y-hidden={app.detent === 'peek'}
    style="height:{Math.max(0, Math.max(settled, dragH ?? 0) - 32)}px"
    role="presentation"
    onpointerdown={(e) => {
      if (scroller.scrollTop <= 0 && (e.target as HTMLElement).closest('[data-drag]')) down(e);
    }}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
  >
    {@render children()}
  </div>
</section>
