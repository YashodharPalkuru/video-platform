/** Hash routes, so a page reload or a shared link lands on the same place: #/<channel>/<video>/<tab>/<item>/<sub> */
import {useEffect, useState} from 'react';

export type Route = {channel?: string; slug?: string; tab?: string; item?: string; sub?: string};
/** Pages that are not a video. Real slugs and channel ids never start with "_". */
export const PAGE = {setup: '_setup', newChannel: '_new', profile: '_profile', skills: '_skills', videos: '_videos', publish: '_publish', library: '_library', insights: '_insights'} as const;
const parse = (): Route => {
  const [channel, slug, tab, item, sub] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  return {channel: channel || undefined, slug: slug || undefined, tab: tab || undefined, item: item || undefined, sub: sub || undefined};
};
export const href = (r: Route) => '#/' + [r.channel, r.slug, r.tab, r.item, r.sub].filter((x) => x !== undefined).map((x) => encodeURIComponent(x!)).join('/');
export const go = (r: Route) => { if (location.hash !== href(r)) location.hash = href(r); };

export const useRoute = () => {
  const [r, set] = useState(parse);
  useEffect(() => { const on = () => set(parse()); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  return r;
};
