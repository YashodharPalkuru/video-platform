/**
 * Text probe for `vp qa`. Rendered only when inputProps.qa is true (never in a normal render): after fonts load it
 * measures every visible text element and logs one line `[vp-qa] {json}` that the CLI reads from the browser log.
 * Mark decoration that may bleed on purpose with data-vp-qa="ignore" on it or any ancestor.
 */
import React from 'react';
import {continueRender, delayRender, useCurrentFrame, useVideoConfig} from 'remotion';

export const QA_LOG_PREFIX = '[vp-qa] ';
export const QA_ROOT_ATTR = 'data-vp-root';

type Box = [number, number, number, number];
export type ProbedText = {text: string; box: Box; clip?: Box; overflow?: boolean};

const r1 = (x: number) => Math.round(x * 10) / 10;

/** Measure the text under `root`, in composition pixels. Exported for tests in a DOM. */
export const measureText = (root: Element, width: number, height: number): ProbedText[] => {
  const rr = root.getBoundingClientRect();
  const sx = width / (rr.width || width), sy = height / (rr.height || height);
  const toBox = (r: {left: number; top: number; width: number; height: number}): Box => [r1((r.left - rr.left) * sx), r1((r.top - rr.top) * sy), r1(r.width * sx), r1(r.height * sy)];
  const byEl = new Map<Element, Text[]>();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n as Text;
    if (!t.data.trim() || !t.parentElement) continue;
    byEl.set(t.parentElement, [...(byEl.get(t.parentElement) ?? []), t]);
  }
  const out: ProbedText[] = [];
  for (const [el, nodes] of byEl) {
    if (el.closest('[data-vp-qa="ignore"], script, style, title')) continue;
    // Visible? Multiply opacity up to the root; skip hidden.
    let op = 1, hidden = false;
    for (let a: Element | null = el; a && a !== root.parentElement; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.display === 'none' || cs.visibility === 'hidden') { hidden = true; break; }
      op *= Number(cs.opacity);
    }
    if (hidden || op < 0.05) continue;
    const rects: DOMRect[] = [];
    for (const t of nodes) { const rg = document.createRange(); rg.selectNodeContents(t); rects.push(...Array.from(rg.getClientRects()).filter((r) => r.width > 0.5 && r.height > 0.5)); }
    if (!rects.length) continue;
    const l = Math.min(...rects.map((r) => r.left)), t = Math.min(...rects.map((r) => r.top));
    const box = toBox({left: l, top: t, width: Math.max(...rects.map((r) => r.right)) - l, height: Math.max(...rects.map((r) => r.bottom)) - t});
    const item: ProbedText = {text: nodes.map((n) => n.data).join(' ').replace(/\s+/g, ' ').trim(), box};
    // Nearest ancestor that hides overflow and cuts this text.
    for (let a: Element | null = el; a && a !== root; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const c = toBox(a.getBoundingClientRect());
      if (box[0] < c[0] - 1 || box[1] < c[1] - 1 || box[0] + box[2] > c[0] + c[2] + 1 || box[1] + box[3] > c[1] + c[3] + 1) { item.clip = c; break; }
    }
    const h = el as HTMLElement;
    if (h.clientWidth > 0 && (h.scrollWidth > h.clientWidth + 1 || (getComputedStyle(h).overflowY !== 'visible' && h.scrollHeight > h.clientHeight + 1))) item.overflow = true;
    out.push(item);
  }
  return out;
};

export const QaProbe: React.FC = () => {
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const [handle] = React.useState(() => delayRender('vp qa: measuring text'));
  React.useEffect(() => {
    let live = true;
    (async () => {
      try { await document.fonts.ready; } catch { /* no font API */ }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (!live) return;
      const root = document.querySelector(`[${QA_ROOT_ATTR}]`);
      try {
        console.log(QA_LOG_PREFIX + JSON.stringify({frame, width, height, items: root ? measureText(root, width, height) : []}));
      } catch (e) {
        console.log(QA_LOG_PREFIX + JSON.stringify({frame, width, height, error: String(e)}));
      }
      continueRender(handle);
    })();
    return () => { live = false; };
  }, [frame, handle, width, height]);
  return null;
};
