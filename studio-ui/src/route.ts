/** Hash routes, so a reload or a shared link lands on the same place: #/<channel>/<video>, #/_setup, #/_analytics. */
import {useEffect, useState} from 'react';

export type Route = {channel?: string; slug?: string; page?: 'setup' | 'analytics' | 'new-channel' | 'channel' | 'templates' | 'styles' | 'library' | 'youtube' | 'idea'; template?: string; style?: string};
const parse = (): Route => {
  const [a, b, c, d] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  // #/_templates, #/_templates/<id>, #/_templates/_new, #/_templates/_from/<channel>/<video>
  if (a === '_templates') return b === '_from' || b === '_example' ? {page: 'templates', template: b, channel: c, slug: d} : {page: 'templates', template: b || undefined};
  // #/_styles, #/_styles/<id>
  if (a === '_styles') return {page: 'styles', style: b || undefined};
  // #/_library/formats, hosts, voices (the tab rides in `slug`); styles have their own page
  if (a === '_library') return {page: 'library', slug: b || undefined};
  if (a === '_setup') return {page: 'setup', channel: b || undefined};
  if (a === '_channel') return {page: 'channel', channel: b || undefined};
  if (a === '_analytics') return {page: 'analytics', channel: b || undefined};
  // #/_youtube/<channel>/<tab>: Releases, Uploads, Playlists, Channel, Comments (the tab rides in `slug`)
  if (a === '_youtube') return {page: 'youtube', channel: b || undefined, slug: c || undefined};
  // #/_idea/<channel>/<id>: talk one idea through (the id rides in `slug`)
  if (a === '_idea') return {page: 'idea', channel: b || undefined, slug: c || undefined};
  if (a === '_new') return {page: 'new-channel'};
  return {channel: a || undefined, slug: b || undefined};
};
export const href = (r: Route) => '#/' + (r.page === 'library' ? ['_library', r.slug] : r.page === 'styles' ? ['_styles', r.style] : r.page === 'templates' ? ['_templates', r.template, ...(r.template === '_from' || r.template === '_example' ? [r.channel, r.slug] : [])] : r.page ? [r.page === 'new-channel' ? '_new' : `_${r.page}`, r.channel, ...((r.page === 'youtube' || r.page === 'idea') && r.slug ? [r.slug] : [])] : [r.channel, r.slug]).filter(Boolean).map((x) => encodeURIComponent(x!)).join('/');
export const go = (r: Route) => { if (location.hash !== href(r)) location.hash = href(r); };
export const useRoute = () => {
  const [r, set] = useState(parse);
  useEffect(() => { const on = () => set(parse()); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  return r;
};
