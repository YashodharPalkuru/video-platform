/** Hash routes, so a reload or a shared link lands on the same place: #/<channel>/<video>, #/_setup, #/_analytics. */
import {useEffect, useState} from 'react';

export type Route = {channel?: string; slug?: string; page?: 'setup' | 'analytics' | 'new-channel'};
const parse = (): Route => {
  const [a, b] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  if (a === '_setup') return {page: 'setup', channel: b || undefined};
  if (a === '_analytics') return {page: 'analytics', channel: b || undefined};
  if (a === '_new') return {page: 'new-channel'};
  return {channel: a || undefined, slug: b || undefined};
};
export const href = (r: Route) => '#/' + (r.page ? [r.page === 'new-channel' ? '_new' : `_${r.page}`, r.channel] : [r.channel, r.slug]).filter(Boolean).map((x) => encodeURIComponent(x!)).join('/');
export const go = (r: Route) => { if (location.hash !== href(r)) location.hash = href(r); };
export const useRoute = () => {
  const [r, set] = useState(parse);
  useEffect(() => { const on = () => set(parse()); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  return r;
};
