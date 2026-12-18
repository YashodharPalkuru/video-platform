/**
 * Style ids that were renamed. A video or shot that still names an old id keeps working: every lookup goes through
 * styleIdOf. New videos and docs use only the current ids.
 */
export const STYLE_ALIASES: Record<string, string> = {
  'spy-titles': 'secret-agent', 'swiss-motion': 'swiss-grid', 'text-flash': 'word-flash', 'silhouette-rhythm': 'silhouette-beat',
  scratchboard: 'print-scroll', 'neon-tubes': 'neon-sign', 'map-3d': 'map-story', 'transit-map': 'metro-map',
  'data-story': 'chart-story', oscilloscope: 'scope-maths', 'hologram-hud': 'holo-spec', circuit: 'circuit-flow',
  screencast: 'screen-walkthrough', cutaway: 'blueprint-cutaway', thermal: 'heat-vision', lidar: 'laser-scan',
  'light-table': 'archive-table', 'radar-sweep': 'dark-report', 'pixel-2d5': 'pixel-diorama', 'lowpoly-island': 'lowpoly-world',
  'history-cartoon': 'history-comic', manga: 'manga-action',
};
export const styleIdOf = (id: string) => STYLE_ALIASES[id] ?? id;
