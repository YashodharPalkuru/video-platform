/** Hash routes, so a page reload or a shared link lands on the same place: #/<channel>/<video>/<tab>/<item> */
import {useEffect, useState} from 'react';

export type Route = {channel?: string; slug?: string; tab?: string; item?: string};
const parse = (): Route => {
  const [channel, slug, tab, item] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  return {channel: channel || undefined, slug: slug || undefined, tab: tab || undefined, item: item || undefined};
};
export const href = (r: Route) => '#/' + [r.channel, r.slug, r.tab, r.item].filter((x) => x !== undefined).map((x) => encodeURIComponent(x!)).join('/');
export const go = (r: Route) => { if (location.hash !== href(r)) location.hash = href(r); };

export const useRoute = () => {
  const [r, set] = useState(parse);
  useEffect(() => { const on = () => set(parse()); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  return r;
};
