<script lang="ts">
  import { ICON, type IconName } from '../lib/icons';

  let {
    name,
    d,
    size = 20,
    stroke = 2,
    fill = 'none',
    label,
    class: cls = '',
  }: { name?: IconName; d?: string; size?: number; stroke?: number; fill?: string; label?: string; class?: string } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  {fill}
  stroke="currentColor"
  stroke-width={stroke}
  stroke-linecap="round"
  stroke-linejoin="round"
  class="shrink-0 {cls}"
  role={label ? 'img' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}><path d={d ?? (name ? ICON[name] : '')} /></svg>
