/** Is the video still the storyboard? Compares the file's length and the plan saved at render with today's plan. */
import {defineCheck, type QaFinding} from '../types';
import {finding} from '../util';

/** First differing leaf between two JSON values: "props.sub: \"3.1 mi\" -> \"3,1 mi\"". */
export const firstDiff = (a: unknown, b: unknown, path = ''): string | null => {
  if (JSON.stringify(a) === JSON.stringify(b)) return null;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const d = firstDiff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], path ? `${path}.${k}` : k);
      if (d) return d;
    }
  }
  const show = (x: unknown) => (x === undefined ? 'none' : JSON.stringify(x).slice(0, 60));
  return `${path || 'value'}: ${show(a)} in the video, ${show(b)} now`;
};

export const freshness = defineCheck({
  id: 'freshness',
  title: 'Video matches the storyboard',
  needs: ['probe'],
  storyboard: true,
  run: ({probe}, {plan, renderedPlan}) => {
    if (!plan) return 'no storyboard';
    const out: QaFinding[] = [];
    const want = plan.durationInFrames / plan.fps;
    if (probe && Math.abs(probe.durationS - want) > 0.25 + 1 / plan.fps)
      out.push(finding('freshness', 'length', 'error', {msg: `video is ${probe.durationS.toFixed(2)} s, the storyboard plans ${want.toFixed(2)} s`, fix: 'the storyboard or voice changed after this render: render again'}));
    if (renderedPlan) {
      const before = new Map(renderedPlan.scenes.map((s) => [s.id, s]));
      for (const s of plan.scenes) {
        const b = before.get(s.id);
        const what = !b ? 'new scene' : b.from !== s.from || b.durationInFrames !== s.durationInFrames ? `timing ${(b.durationInFrames / plan.fps).toFixed(2)} s in the video, ${(s.durationInFrames / plan.fps).toFixed(2)} s now` : b.component !== s.component ? `component ${b.component} -> ${s.component}` : firstDiff(b.props, s.props);
        if (what) out.push(finding('freshness', 'scene', 'error', {scene: s.id, time: s.from / plan.fps, msg: `scene ${s.id} differs from the storyboard (${what})`, fix: 'render again; if it persists, the channel\'s Remotion root and channel.yaml disagree (units, locales)'}, plan));
      }
      const gone = renderedPlan.scenes.filter((s) => !plan.scenes.some((x) => x.id === s.id));
      for (const s of gone) out.push(finding('freshness', 'removed', 'error', {msg: `scene ${s.id} is in the video but no longer in the storyboard`, subject: s.id, fix: 'render again'}));
    }
    return out;
  },
});
