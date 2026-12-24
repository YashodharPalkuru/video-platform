/** Hash routes, so a reload or a shared link lands on the same place: #/<channel>/<video>, #/_settings/<section>/<channel>. */
import {useEffect, useState} from 'react';

export type Page = 'ideas' | 'idea' | 'new' | 'settings' | 'new-channel' | 'templates' | 'styles' | 'library' | 'youtube';
export type Route = {channel?: string; slug?: string; page?: Page; template?: string; style?: string; section?: string};

/** Pages whose address is #/_<page>/<channel>/<slug>: ideas, one idea, a new video, YouTube (its tab rides in `slug`). */
const PLAIN: Page[] = ['ideas', 'idea', 'new', 'youtube'];
/** Addresses from before Settings was one page; old links and bookmarks still land. */
const MOVED: Record<string, (b?: string) => Route> = {
  _setup: (channel) => ({page: 'settings', section: 'models', channel}),
  _channel: (channel) => ({page: 'settings', section: 'profile', channel}),
  _analytics: (channel) => ({page: 'youtube', slug: 'dashboard', channel}),
  _new: () => ({page: 'new-channel'}),
};
export const readRoute = (): Route => {
  const [a, b, c, d] = location.hash.replace(/^#\/?/, '').split('/').map((x) => decodeURIComponent(x) || undefined);
  if (!a?.startsWith('_')) return {channel: a, slug: b};
  // #/_templates, #/_templates/<id>, #/_templates/_new, #/_templates/_from/<channel>/<video>
  if (a === '_templates') return b === '_from' || b === '_example' ? {page: 'templates', template: b, channel: c, slug: d} : {page: 'templates', template: b};
  if (a === '_styles') return {page: 'styles', style: b};
  // #/_library/formats, hosts, voices (the tab rides in `slug`); templates and styles have their own pages
  if (a === '_library') return {page: 'library', slug: b};
  if (a === '_settings') return {page: 'settings', section: b, channel: c};
  if (a === '_new-channel') return {page: 'new-channel'};
  const page = PLAIN.find((p) => a === (p === 'new' ? '_new-video' : `_${p}`));
  return page ? {page, channel: b, slug: c} : MOVED[a]?.(b) ?? {};
};
const path = (r: Route): (string | undefined)[] => {
  switch (r.page) {
    case undefined: return [r.channel, r.slug];
    case 'library': return ['_library', r.slug];
    case 'styles': return ['_styles', r.style];
    case 'templates': return ['_templates', r.template, ...(r.template === '_from' || r.template === '_example' ? [r.channel, r.slug] : [])];
    case 'settings': return ['_settings', r.section ?? 'profile', r.channel];
    case 'new-channel': return ['_new-channel'];
    default: return [r.page === 'new' ? '_new-video' : `_${r.page}`, r.channel, r.slug];
  }
};
export const href = (r: Route) => '#/' + path(r).filter(Boolean).map((x) => encodeURIComponent(x!)).join('/');
export const go = (r: Route) => { if (location.hash !== href(r)) location.hash = href(r); };
export const useRoute = () => {
  const [r, set] = useState(readRoute);
  useEffect(() => { const on = () => set(readRoute()); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  return r;
};
