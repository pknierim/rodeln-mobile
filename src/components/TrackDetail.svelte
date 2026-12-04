<script lang="ts">
  import Icon from './Icon.svelte';
  import { COND, longDay, relDay, RIDEABLE_DAYS } from '../lib/conditions';
  import { directionsUrl, distance, duration, haversineKm, length, metres, wikiUrl } from '../lib/format';
  import { app, closeTrack, loadDetail } from '../lib/state.svelte';
  import type { IconName } from '../lib/icons';
  import type { Report, TrackDetail, TrackIndex } from '../lib/types';

  let { track }: { track: TrackIndex } = $props();

  const row = $derived(app.rows.find((r) => r.t.id === track.id));
  const s = $derived(row?.s ?? { c: 0 as const, date: null, when: null, stale: false, rideable: false, days: null });
  let detail = $state<TrackDetail | null>(null);
  let failed = $state(false);
  let allReports = $state(false);
  let allText = $state(false);
  let toast = $state<string | null>(null);

  $effect(() => {
    const id = track.id;
    detail = null;
    failed = false;
    allReports = false;
    allText = false;
    loadDetail(id)
      .then((d) => {
        if (track.id === id) detail = d;
      })
      .catch(() => (failed = true));
  });

  $effect(() => {
    document.title = `${track.name} – Rodeln`;
    return () => (document.title = 'Rodeln – Rodelbahnen in deiner Nähe');
  });

  const reports = $derived.by<Report[]>(() => {
    const seen = new Set<string>();
    return [...(app.cond?.recent[track.id] ?? []), ...(detail?.reports ?? [])]
      .filter((r) => {
        const k = `${r.date}|${r.author}|${r.text.slice(0, 40)}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  });
  const weekCount = $derived(reports.filter((r) => r.date >= new Date(Date.now() - RIDEABLE_DAYS * 864e5).toISOString().slice(0, 10)).length);

  const target = $derived(detail?.parking[0] ?? detail?.finish ?? { lat: track.lat, lon: track.lon });

  /** Length of the separate uphill path(s) drawn on the map, in metres (0 = none). */
  const walkPathM = $derived.by(() => {
    let m = 0;
    for (const f of detail?.map?.features ?? []) {
      if (f.geometry.type !== 'LineString' || (f.properties as { type?: string })?.type !== 'gehweg') continue;
      const c = f.geometry.coordinates;
      for (let i = 1; i < c.length; i++) m += haversineKm({ lat: c[i - 1][1], lon: c[i - 1][0] }, { lat: c[i][1], lon: c[i][0] }) * 1000;
    }
    return Math.round(m);
  });
  const hasLift = $derived(track.lift.length > 0);

  interface Amenity {
    label: string;
    value: string;
    icon: IconName;
    on: boolean;
  }
  const amenities = $derived.by<Amenity[]>(() => {
    const t = track;
    const d = detail;
    const lightVal = t.light === 'ja' ? (d?.nightDays.length ? d.nightDays.join(', ') : 'Ja') : t.light === 'teilweise' ? 'Teilweise' : t.light === 'nein' ? 'Keine' : 'Unbekannt';
    const rental = t.rent ? (d?.rental[0]?.name ? `Ja · ${d.rental[0].name}` : 'Ja') : t.rent === false ? 'Nein' : 'Unbekannt';
    return [
      { label: 'Aufstiegshilfe', value: hasLift ? t.lift.join(', ') : 'Keine', icon: 'lift', on: hasLift },
      { label: 'Beleuchtung', value: lightVal, icon: 'moon', on: t.light === 'ja' || t.light === 'teilweise' },
      { label: 'Öffis', value: t.pt ?? 'Unbekannt', icon: 'bus', on: t.pt != null && t.pt !== 'Nein' },
      { label: 'Hütte', value: t.hut ?? 'Keine', icon: 'hut', on: !!t.hut },
      { label: 'Rodelverleih', value: rental, icon: 'sled', on: !!t.rent },
      { label: 'Schwierigkeit', value: t.diff ? t.diff[0].toUpperCase() + t.diff.slice(1) : 'Unbekannt', icon: 'mountain', on: !!t.diff },
      { label: 'Lawinengefahr', value: t.aval ? t.aval[0].toUpperCase() + t.aval.slice(1) : 'Unbekannt', icon: 'warning', on: !!t.aval },
      {
        label: 'Eigener Gehweg',
        value: detail ? `${detail.walkSeparate ?? (walkPathM ? 'Ja' : 'Unbekannt')}${walkPathM ? ` · ${length(walkPathM)}` : ''}` : '…',
        icon: 'walk',
        on: detail?.walkSeparate === 'Ja' || detail?.walkSeparate === 'Teilweise' || walkPathM > 0,
      },
    ];
  });

  async function share() {
    const data = { title: track.name, text: `${track.name} – Rodelbahn`, url: location.href };
    try {
      if (navigator.share) await navigator.share(data);
      else {
        await navigator.clipboard.writeText(location.href);
        toast = 'Link kopiert';
        setTimeout(() => (toast = null), 1800);
      }
    } catch {
      /* user cancelled */
    }
  }

  const statusText = $derived(
    !s.date
      ? 'Noch kein Bericht in dieser Saison'
      : s.stale
        ? `Letzter Bericht ${s.when} – der Zustand kann sich geändert haben`
        : `Bericht von ${s.when}${weekCount > 1 ? ` · ${weekCount} Berichte in 7 Tagen` : ''}`,
  );
</script>

<article class="flex flex-col px-5 pb-[calc(env(safe-area-inset-bottom)+28px)]" aria-labelledby="track-title">
  <div data-drag class="flex touch-none items-start gap-3">
    <div class="min-w-0 flex-1 pt-0.5">
      <p class="truncate text-[13px] font-semibold text-ink-2">
        {[track.region, row && app.user ? `${distance(row.km)} entfernt` : null, track.hut ? `Hütte: ${track.hut}` : null].filter(Boolean).join(' · ')}
      </p>
      <h1 id="track-title" class="mt-1 text-[30px] leading-[1.12] font-extrabold tracking-[-0.03em] text-balance">{track.name}</h1>
    </div>
    <div class="flex shrink-0 gap-2">
      <button
        class="press grid size-11 place-items-center rounded-full bg-chip text-ink"
        aria-label={app.isFav(track.id) ? 'Aus Favoriten entfernen' : 'Als Favorit merken'}
        aria-pressed={app.isFav(track.id)}
        onclick={() => app.toggleFav(track.id)}
      >
        <Icon name="heart" size={20} fill={app.isFav(track.id) ? '#E5484D' : 'none'} class={app.isFav(track.id) ? 'text-[#E5484D]' : ''} stroke={2.1} />
      </button>
      <button class="press grid size-11 place-items-center rounded-full bg-chip text-ink" aria-label="Teilen" onclick={share}>
        <Icon name="share" size={19} stroke={2.2} />
      </button>
      <button class="press grid size-11 place-items-center rounded-full bg-chip text-ink" aria-label="Schließen" onclick={closeTrack}>
        <Icon name="close" size={18} stroke={2.4} />
      </button>
    </div>
  </div>

  {#if walkPathM > 0}
    <!-- map legend: only tracks with a separate uphill path have a second line on the map -->
    <div class="cond-{s.c} mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] font-semibold text-ink-2" aria-label="Kartenlegende">
      <span class="flex items-center gap-1.5">
        <svg width="26" height="8" viewBox="0 0 26 8" aria-hidden="true"><path d="M2 4h22" stroke="var(--solid)" stroke-width="4" stroke-linecap="round" /></svg>
        Rodelbahn
      </span>
      <span class="flex items-center gap-1.5">
        <svg width="26" height="8" viewBox="0 0 26 8" aria-hidden="true"><path d="M2 4h22" stroke="var(--ink)" stroke-width="2.6" stroke-dasharray="4 3" /></svg>
        Aufstieg (Gehweg) · {length(walkPathM)}
      </span>
    </div>
  {/if}

  {#if track.wip}
    <p class="mt-3 rounded-2xl bg-off px-4 py-2.5 text-[13px] font-medium text-ink-2">Dieser Eintrag ist auf winterrodeln.org noch unvollständig.</p>
  {/if}

  <a href="#berichte" class="cond-{s.c} press mt-4 flex items-center gap-3 rounded-[20px] bg-[var(--soft)] px-3.5 py-3 text-ink no-underline" onclick={(e) => { e.preventDefault(); document.getElementById('berichte')?.scrollIntoView({ behavior: 'smooth' }); app.detent = 'full'; }}>
    <span class="grid size-11 shrink-0 place-items-center rounded-[14px] bg-[var(--solid)]" style="color:{COND[s.c].fg}" class:opacity-60={s.stale}>
      <Icon d={COND[s.c].icon} size={24} stroke={2.4} />
    </span>
    <span class="flex min-w-0 flex-1 flex-col gap-0.5">
      <span class="text-xl font-extrabold tracking-[-0.02em] text-[var(--text)]">{COND[s.c].label}</span>
      <span class="text-[13px] font-medium text-ink-2">{statusText}</span>
    </span>
    <Icon name="chevronRight" size={18} stroke={2.4} class="text-ink-2" />
  </a>

  <div class="mt-3 grid grid-cols-3 gap-2.5">
    {#each [{ v: length(track.len), l: 'Länge', i: 'route' }, { v: metres(track.drop), l: 'Höhenmeter', i: 'mountain' }, { v: duration(track.walk), l: 'Aufstieg', i: 'clock' }] as st (st.l)}
      <div class="flex flex-col gap-1.5 rounded-[18px] border border-hair bg-card px-3 py-3.5">
        <Icon name={st.i as IconName} size={20} stroke={2.1} class="text-accent" />
        <span class="text-[22px] font-extrabold tracking-[-0.025em]">{st.v}</span>
        <span class="text-xs font-semibold text-ink-3">{st.l}</span>
      </div>
    {/each}
  </div>

  <div class="mt-3 grid grid-cols-2 gap-2.5">
    <a href={directionsUrl(target)} target="_blank" rel="noopener" class="press flex h-[52px] items-center justify-center gap-2 rounded-2xl bg-accent text-base font-bold text-on-accent no-underline">
      <Icon name="locate" size={19} fill="currentColor" stroke={0} />Navigieren
    </a>
    <a href={directionsUrl(target, 'transit')} target="_blank" rel="noopener" class="press flex h-[52px] items-center justify-center gap-2 rounded-2xl bg-chip text-base font-bold text-ink no-underline">
      <Icon name="bus" size={19} stroke={2.1} />Mit Öffis
    </a>
  </div>

  <h2 class="mt-7 mb-3 text-[19px] font-extrabold tracking-[-0.02em]">Ausstattung</h2>
  <div class="grid grid-cols-2 gap-2.5">
    {#each amenities as a (a.label)}
      <div class="flex items-center gap-2.5 rounded-2xl border border-hair bg-card px-3 py-2.5">
        <span class="grid size-[34px] shrink-0 place-items-center rounded-[11px] {a.on ? 'bg-accent-soft text-accent' : 'bg-off text-off-ink'}">
          <Icon name={a.icon} size={18} stroke={2.1} />
        </span>
        <span class="flex min-w-0 flex-col">
          <span class="text-xs font-semibold text-ink-3">{a.label}</span>
          <span class="truncate text-sm font-bold {a.on ? 'text-ink' : 'text-ink-3'}">{a.value}</span>
        </span>
      </div>
    {/each}
  </div>

  {#if !detail && !failed}
    <div class="mt-7 flex flex-col gap-2.5" aria-hidden="true">
      <div class="skeleton h-6 w-40"></div>
      <div class="skeleton h-28 rounded-[20px]"></div>
      <div class="skeleton h-28 rounded-[20px]"></div>
    </div>
  {:else if failed}
    <p class="mt-6 rounded-2xl bg-card p-4 text-sm text-ink-2">Details sind offline nicht verfügbar. Öffne die Bahn einmal mit Verbindung, dann ist sie gespeichert.</p>
  {/if}

  {#if detail?.stops.length}
    <h2 class="mt-7 mb-3 text-[19px] font-extrabold tracking-[-0.02em]">Anreise mit Öffis</h2>
    <div class="flex flex-col gap-2.5 rounded-[20px] border border-hair bg-card p-4">
      {#each detail.stops.slice(0, 2) as stop (stop.name)}
        <div class="flex flex-col gap-1.5">
          <div class="flex flex-wrap items-center gap-1.5">
            {#each stop.lines.slice(0, 4) as l (l)}
              <span class="rounded-lg bg-ink px-2 py-0.5 text-[13px] font-extrabold text-sheet">{l.replace(/^Bus /, '')}</span>
            {/each}
            <span class="text-[15px] font-bold">{stop.name}</span>
          </div>
          {#if stop.walkMin}<p class="text-sm text-ink-2">{stop.walkMin} min zu Fuß{stop.walkM ? ` (${metres(stop.walkM)})` : ''} zum Start der Bahn</p>{/if}
        </div>
      {/each}
      {#if detail.ptDescription[0]}<p class="text-sm leading-relaxed text-ink-2">{detail.ptDescription[0]}</p>{/if}
    </div>
  {/if}

  <div class="mt-7 mb-3 flex items-baseline justify-between">
    <h2 id="berichte" class="scroll-mt-4 text-[19px] font-extrabold tracking-[-0.02em]">Neueste Berichte</h2>
    {#if reports.length}<span class="text-[13px] font-semibold text-ink-3">{reports.length} in dieser Saison</span>{/if}
  </div>
  {#if reports.length}
    <div class="flex flex-col gap-2.5">
      {#each reports.slice(0, allReports ? 12 : 3) as r (r.date + r.author + r.text.slice(0, 20))}
        <article class="rounded-[20px] border border-hair bg-card px-4 py-3.5">
          <div class="flex items-center gap-2 text-[13px]">
            <span class="cond-{r.c} flex h-6 items-center gap-1 rounded-full bg-[var(--soft)] pr-2.5 pl-1.5 font-bold text-[var(--text)]">
              <Icon d={COND[r.c].icon} size={13} stroke={2.6} />{COND[r.c].label}
            </span>
            <span class="font-semibold text-ink-2">{longDay(r.date)}</span>
            <span class="ml-auto truncate font-medium text-ink-3">{r.author}</span>
          </div>
          {#if r.text}<p class="mt-2.5 text-[15px] leading-normal break-words whitespace-pre-line">{r.text}</p>{/if}
        </article>
      {/each}
      {#if reports.length > 3 && !allReports}
        <button class="press h-11 rounded-2xl bg-chip text-[15px] font-bold text-ink" onclick={() => (allReports = true)}>Ältere Berichte anzeigen</button>
      {/if}
    </div>
  {:else}
    <p class="rounded-[20px] border border-hair bg-card p-4 text-[15px] text-ink-2">
      {s.date ? `Letzter Bericht: ${relDay(s.date)}.` : 'Für diese Bahn gibt es in dieser Saison noch keinen Bericht.'}
    </p>
  {/if}
  <a
    href="{wikiUrl(track.title)}#Eintragen"
    target="_blank"
    rel="noopener"
    class="press mt-2.5 flex h-12 items-center justify-center gap-1.5 rounded-[15px] bg-chip text-[15px] font-bold text-ink no-underline"
  >
    Bericht eintragen <Icon name="external" size={15} stroke={2.3} />
  </a>

  {#each detail?.huts ?? [] as hut (hut.title)}
    <h2 class="mt-7 mb-3 text-[19px] font-extrabold tracking-[-0.02em]">Hütte</h2>
    <div class="flex flex-col gap-3 rounded-[20px] border border-hair bg-card p-4">
      <div class="flex items-center gap-3">
        <span class="grid size-12 shrink-0 place-items-center rounded-[15px] bg-accent-soft text-accent"><Icon name="hut" size={24} stroke={2.1} /></span>
        <span class="flex min-w-0 flex-col gap-0.5">
          <span class="text-[17px] font-bold">{hut.name}</span>
          <span class="text-[13px] font-medium text-ink-2">Gasthaus{hut.elevation ? ` · ${metres(hut.elevation)}` : ''}</span>
        </span>
      </div>
      {#if hut.overnight || hut.rental || hut.smokefree}
        <div class="flex flex-wrap gap-1.5">
          {#if hut.overnight}<span class="rounded-[10px] bg-chip px-2.5 py-1 text-[13px] font-semibold text-ink-2">Übernachtung</span>{/if}
          {#if hut.rental}<span class="rounded-[10px] bg-chip px-2.5 py-1 text-[13px] font-semibold text-ink-2">Rodelverleih</span>{/if}
          {#if hut.smokefree}<span class="rounded-[10px] bg-chip px-2.5 py-1 text-[13px] font-semibold text-ink-2">Rauchfrei</span>{/if}
        </div>
      {/if}
      {#if hut.phone.length || hut.homepage}
        <div class="grid grid-cols-2 gap-2.5">
          {#if hut.phone[0]}
            <a href="tel:{hut.phone[0].replace(/[^+\d]/g, '')}" class="press flex h-11 items-center justify-center gap-1.5 rounded-[14px] bg-chip text-[15px] font-bold text-ink no-underline">
              <Icon name="phone" size={17} stroke={2.1} />Anrufen
            </a>
          {/if}
          {#if hut.homepage}
            <a href={hut.homepage} target="_blank" rel="noopener" class="press flex h-11 items-center justify-center gap-1.5 rounded-[14px] bg-chip text-[15px] font-bold text-ink no-underline">
              <Icon name="globe" size={17} stroke={2.1} />Website
            </a>
          {/if}
        </div>
      {/if}
    </div>
  {/each}

  {#if detail?.image}
    <figure class="mt-7 overflow-hidden rounded-[20px] border border-hair bg-card">
      <img src={detail.image.thumb} alt="Foto der Rodelbahn {track.name}" loading="lazy" decoding="async" class="aspect-[4/3] w-full object-cover" width="640" height="480" />
      <figcaption class="px-4 py-2.5 text-xs text-ink-3">
        Foto{detail.image.author ? `: ${detail.image.author}` : ''}{detail.image.license ? ` · ${detail.image.license}` : ''} ·
        <a href={detail.image.page} target="_blank" rel="noopener" class="underline">Quelle</a>
      </figcaption>
    </figure>
  {/if}

  {#if detail?.description.length}
    <h2 class="mt-7 mb-2.5 text-[19px] font-extrabold tracking-[-0.02em]">Über die Bahn</h2>
    {#each detail.description.slice(0, allText ? undefined : 1) as p, i (i)}
      <p class="mb-3 text-[15px] leading-relaxed whitespace-pre-line">{p}</p>
    {/each}
    {#if detail.description.length > 1 && !allText}
      <button class="self-start py-1.5 text-[15px] font-bold text-accent" onclick={() => (allText = true)}>Mehr lesen</button>
    {/if}
  {/if}

  {#if detail?.webcams.length}
    <h2 class="mt-7 mb-3 text-[19px] font-extrabold tracking-[-0.02em]">Webcams</h2>
    <div class="flex flex-col gap-2">
      {#each detail.webcams.slice(0, 3) as w (w)}
        <a href={w} target="_blank" rel="noopener" class="press flex h-12 items-center gap-2.5 rounded-[15px] bg-chip px-4 text-[15px] font-semibold text-ink no-underline">
          <Icon name="camera" size={18} stroke={2.1} /><span class="truncate">{new URL(w).hostname.replace(/^www\./, '')}</span>
        </a>
      {/each}
    </div>
  {/if}

  <a
    href={wikiUrl(track.title)}
    target="_blank"
    rel="noopener"
    class="press mt-7 flex h-[50px] items-center justify-center gap-2 rounded-2xl border-[1.5px] border-hair-2 text-[15px] font-bold text-ink no-underline"
  >
    Auf winterrodeln.org öffnen <Icon name="external" size={16} stroke={2.3} />
  </a>
  <p class="mt-3.5 text-xs leading-relaxed text-ink-3">
    Beschreibung und Berichte: <a class="underline" href={wikiUrl(track.title)} target="_blank" rel="noopener">winterrodeln.org</a>, lizenziert unter der GNU-Lizenz für freie Dokumentation.
    {#if detail}Stand des Eintrags: {new Date(detail.revision).toLocaleDateString('de-AT')}.{/if}
  </p>

  {#if toast}
    <div role="status" class="fixed bottom-[calc(env(safe-area-inset-bottom)+24px)] left-1/2 z-50 -translate-x-1/2 rounded-full bg-chip-on px-4 py-2.5 text-sm font-semibold text-chip-on-ink shadow-lg">{toast}</div>
  {/if}
</article>
