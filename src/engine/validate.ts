import {z} from 'zod';
import {Lang, Storyboard, MARKER_RE, stripMarkers, defaultGround} from '../schema/storyboard';
import {expandText, handTypedUnits, quantityRefs, Quantities} from './quantities';

/** Channel component registry: name -> the React component and the zod schema of its props. */
/** Component name -> React component + zod props. `facts` (optional) lists the numbers in its props that are data claims; default: keys named value/values. */
export type Registry = Record<string, {component: unknown; props: z.ZodTypeAny; facts?: (props: Record<string, any>) => Array<{where: string; value: number}>}>;

export type Issue = {level: 'error' | 'warn'; where: string; msg: string};

const markersOf = (s?: string) => new Set([...(s ?? '').matchAll(MARKER_RE)].map((m) => m[1]));

/** Collect "@marker" references anywhere in props. */
const refsOf = (v: unknown, out = new Set<string>()): Set<string> => {
  if (typeof v === 'string') { const m = /^@([a-z0-9_-]+?)(?:[+-]\d+(?:\.\d+)?)?$/i.exec(v); if (m) out.add(m[1]); }
  else if (Array.isArray(v)) v.forEach((x) => refsOf(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => refsOf(x, out));
  return out;
};
const textRefsOf = (v: unknown, out = new Set<string>()): Set<string> => {
  if (typeof v === 'string' && v.startsWith('$text.')) out.add(v.slice(6));
  else if (Array.isArray(v)) v.forEach((x) => textRefsOf(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => textRefsOf(x, out));
  return out;
};
const subText = (v: unknown, t: Record<string, Record<string, string | undefined>>, qs: Quantities = {}, base = 'en'): unknown =>
  typeof v === 'string' && v.startsWith('$text.') ? expandText(t[v.slice(6)]?.[base] ?? 'x', base, qs)
  : typeof v === 'string' && v.startsWith('$q.') ? expandText(v, base, qs)
  : Array.isArray(v) ? v.map((x) => subText(x, t, qs, base))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, subText(x, t, qs, base)])) : v;
/** Props named unit/suffix/prefix whose value is a convertible unit (km, ft, mph...): one system only. */
const CONVERTIBLE = /^\s*(km|m|mi|ft|kg|lb|lbs|mph|km\/h|kph|°\s?[CF]|miles?|feet|met(er|re)s?|kilomet(er|re)s?)\s*$/i;
const unitPropsOf = (v: unknown, path = '', out: [string, string][] = []): [string, string][] => {
  if (Array.isArray(v)) v.forEach((x, i) => unitPropsOf(x, `${path}[${i}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
    if (/^(unit|suffix|prefix)$/.test(k) && typeof x === 'string' && CONVERTIBLE.test(x)) out.push([path ? `${path}.${k}` : k, x]);
    else unitPropsOf(x, path ? `${path}.${k}` : k, out);
  }
  return out;
};
/** Every string inside props (for $q.key refs and hand-typed units). */
const stringsOf = (v: unknown, out: string[] = []): string[] => {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => stringsOf(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => stringsOf(x, out));
  return out;
};

/** Full check: schema, component names, component props, markers, text keys, quantities, hand-typed units, per-language coverage. */
export const validateStoryboard = (raw: unknown, registry: Registry, channelLangs?: string[], transitions?: string[], channelBase?: string, grounds?: string[]): {ok: boolean; issues: Issue[]; storyboard?: Storyboard} => {
  const issues: Issue[] = [];
  const parsed = Storyboard.safeParse(raw);
  if (!parsed.success) {
    for (const e of parsed.error.issues) issues.push({level: 'error', where: e.path.join('.'), msg: e.message});
    return {ok: false, issues};
  }
  const sb = parsed.data;
  const base = sb.meta.base;
  if (channelBase && base !== channelBase) issues.push({level: 'error', where: 'meta.base', msg: `base language is "${base}" but channel.yaml baseLanguage is "${channelBase}"; set meta.base`});
  if (!sb.meta.langs.includes(base)) issues.push({level: 'warn', where: 'meta.langs', msg: `base language "${base}" is not in meta.langs`});
  if (channelLangs) for (const l of sb.meta.langs) if (!channelLangs.includes(l)) issues.push({level: 'error', where: 'meta.langs', msg: `"${l}" is not in channel.yaml languages (${channelLangs.join(', ')})`});
  const qs = sb.quantities;
  const usedQ = new Set<string>();
  const ids = new Set<string>();
  for (const s of sb.scenes) {
    const w = `scene ${s.id}`;
    if (ids.has(s.id)) issues.push({level: 'error', where: w, msg: 'duplicate id'});
    ids.add(s.id);
    const reg = registry[s.component];
    if (!reg) { issues.push({level: 'error', where: w, msg: `unknown component "${s.component}". Known: ${Object.keys(registry).join(', ')}`}); continue; }
    const pr = reg.props.safeParse(subText(s.props, s.text, qs, base));
    if (!pr.success) for (const e of pr.error.issues) issues.push({level: 'error', where: `${w}.props.${e.path.join('.')}`, msg: e.message});
    for (const k of textRefsOf(s.props)) if (!s.text[k]) issues.push({level: 'error', where: w, msg: `$text.${k} used but not defined in text`});
    const refs = refsOf(s.props);
    refsOf((s.sfx ?? []).map((x) => x.at), refs);
    for (const lang of sb.meta.langs) {
      const narr = s.narration?.[lang as Lang];
      if (s.narration && !narr) issues.push({level: lang === base ? 'error' : 'warn', where: w, msg: `missing ${lang} narration`});
      for (const [k, t] of Object.entries(s.text)) if (!t[lang as Lang]) issues.push({level: 'warn', where: w, msg: `text.${k} missing ${lang}`});
      const have = markersOf(narr ?? s.narration?.[base]);
      for (const r of refs) if (!have.has(r)) issues.push({level: 'error', where: w, msg: `@${r} used in props but no {#${r}} in ${lang} narration`});
      if (narr && !stripMarkers(narr)) issues.push({level: 'warn', where: w, msg: `${lang} narration is only markers`});
    }
    if (s.duration.fixed && s.narration) issues.push({level: 'warn', where: w, msg: 'fixed duration with narration: voice may be cut'});
    // Quantities: every reference defined; no units typed by hand (both systems must come from the quantities table).
    const narrs = Object.entries(s.narration ?? {}).filter(([, v]) => v) as [string, string][];
    const texts = Object.entries(s.text).flatMap(([k, t]) => Object.entries(t).filter(([, v]) => v).map(([l, v]) => [`text.${k}.${l}`, l, v as string] as const));
    const propStrings = stringsOf(s.props);
    for (const str of [...narrs.map(([, v]) => v), ...texts.map((t) => t[2]), ...propStrings]) {
      for (const k of quantityRefs(str)) {
        usedQ.add(k);
        if (!qs[k]) issues.push({level: 'error', where: w, msg: `quantity "${k}" used but not defined in storyboard.quantities`});
      }
    }
    const screen = [...texts.map((t) => t[2]), ...propStrings];
    for (const [k, u] of unitPropsOf(s.props)) issues.push({level: 'warn', where: w, msg: `props.${k} = "${u}" shows one unit system only. Use a quantity: valueLabel "$q.key" (both systems)`});
    for (const str of screen) if (/\{q:[a-z0-9_]+:n\}/i.test(str)) issues.push({level: 'warn', where: w, msg: '{q:key:n} is for narration; use {q:key} on screen'});
    for (const [, v] of narrs) if (/\{q:[a-z0-9_]+:[12]\}/i.test(v)) issues.push({level: 'warn', where: w, msg: '{q:key:1}/{q:key:2} are for on-screen text; narration uses {q:key}'});
    // Both systems on screen: a scene that shows only part 1 (or 2) of a quantity must also show the other part.
    for (const lang of sb.meta.langs) {
      const shown = screen.filter((x) => !/^\$text\./.test(x)).join(' ') + ' ' + Object.values(s.text).map((t) => t[lang as Lang] ?? '').join(' ');
      for (const m of shown.matchAll(/\{q:([a-z0-9_]+):([12])\}/gi)) {
        if (!new RegExp(`\\{q:${m[1]}(:${m[2] === '1' ? 2 : 1})?\\}`, 'i').test(shown)) issues.push({level: 'warn', where: w, msg: `${lang}: only part ${m[2]} of quantity "${m[1]}" is on screen; show {q:${m[1]}:${m[2] === '1' ? 2 : 1}} too`});
      }
    }
    if (!s.manualUnits) {
      for (const [lang, v] of narrs) for (const u of handTypedUnits(v, lang)) issues.push({level: 'warn', where: w, msg: `narration.${lang}: "${u}" is a unit typed by hand. Use {q:key} (or set manualUnits for an intentional analogy)`});
      for (const [where, lang, v] of texts) for (const u of handTypedUnits(v, lang)) issues.push({level: 'warn', where: w, msg: `${where}: "${u}" is a unit typed by hand. Use {q:key} so both systems show`});
    }
  }
  sb.scenes.forEach((s, i) => {
    const t = s.motion.transition;
    if (t && transitions && !transitions.includes(t)) issues.push({level: 'error', where: `scene ${s.id}`, msg: `transition "${t}" is not one of the channel's: ${transitions.join(', ') || '(none)'}`});
    if (t && i === sb.scenes.length - 1) issues.push({level: 'warn', where: `scene ${s.id}`, msg: 'transition on the last scene has no next scene'});
    const g = s.ground;
    if (g && grounds && !['light', 'dark', ...grounds].includes(g)) issues.push({level: 'error', where: `scene ${s.id}`, msg: `ground "${g}" is not one of the channel's: ${['light', ...grounds].join(', ')}`});
    if (g === 'dark') issues.push({level: 'warn', where: `scene ${s.id}`, msg: 'ground "dark" is the old name of "ink": use ink'});
  });
  const mg = sb.meta.ground;
  if (mg && grounds && !['light', 'dark', ...grounds].includes(mg)) issues.push({level: 'error', where: 'meta.ground', msg: `ground "${mg}" is not one of the channel's: ${['light', ...grounds].join(', ')}`});
  if (sb.meta.theme) issues.push({level: 'warn', where: 'meta.theme', msg: `videos have no light/dark mode any more: replace "theme": "${sb.meta.theme}" with "ground": "${defaultGround({theme: sb.meta.theme})}" (or set ground per scene)`});
  for (const k of Object.keys(qs)) if (!usedQ.has(k)) issues.push({level: 'warn', where: `quantities.${k}`, msg: 'defined but never used'});
  return {ok: !issues.some((i) => i.level === 'error'), issues, storyboard: sb};
};
