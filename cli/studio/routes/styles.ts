/** The style gallery (/api/styles). */
import {existsSync, readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {isInside} from '../../../src/host/os';
import {auditStyles, loadStylesLenient, styleQuality} from '../../../src/styles/library';
import {suggestStyles, topicGuests} from '../../../src/styles/suggest';
import {HttpError, readBody, send, serveFile} from '../http';
import {styleSummary} from '../styles';
import {PLATFORM} from '../workspace';
import type {Request, Route} from './table';

export const stylesRoutes: Route<Request>[] = [
  {path: 'styles', handle: async ({req, res, url, parts}) => {
    // Styles (the platform's library, templates/styles/<id>/): the gallery, one style, its preview files, and the suggester.
    const id = parts[2];
    const {styles, broken} = loadStylesLenient(PLATFORM);
    // The auditor reads every style's files: only for the gallery and a style's page, not for each preview file.
    const audited = () => new Map(auditStyles(styles).map((a) => [a.id, a]));
    if (!id && req.method === 'GET') { const audits = audited(); return send(res, 200, {styles: [...styles.map((e) => styleSummary(e, audits.get(e.id))), ...broken.map((b) => ({id: b.id, title: b.id, summary: '', bestFor: [], needs: [], uses: [], render: 'scenes', palette: [], signatures: [], problems: [], broken: b.error}))]}); }
    if (id === 'suggest' && !parts[3] && req.method === 'POST') {
      const b = await readBody(req);
      const topic = typeof b.topic === 'string' ? b.topic.slice(0, 2000) : '';
      if (!topic.trim()) throw new HttpError(400, 'say what the video is about');
      const specs = styles.map((x) => x.spec);
      const r = suggestStyles(specs, {topic, quality: styleQuality(auditStyles(styles))});
      const top = r.base.filter((x) => x.score > 0);
      return send(res, 200, {base: top.slice(0, 3), guests: topicGuests(specs, topic, top[0]?.id)});
    }
    const entry = styles.find((x) => x.id === id);
    if (id && !entry) throw new HttpError(404, `no style ${id}`);
    if (entry && parts[3] === 'file' && req.method === 'GET') {
      // only the style's own preview files: a poster or clip inside templates/styles/<id>/
      const rel = url.searchParams.get('p') ?? '';
      const file = resolve(entry.dir, rel);
      if (!/\.(png|jpe?g|webp|gif|mp4|webm)$/i.test(rel) || !isInside(entry.dir, file) || file === entry.dir) throw new HttpError(400, 'not a preview file');
      if (!existsSync(file)) throw new HttpError(404, 'no such preview');
      return serveFile(req, res, file);
    }
    if (entry && !parts[3] && req.method === 'GET') {
      const md = join(entry.dir, 'style.md');
      const clips = (entry.spec.library?.scenes ?? []).filter((sc) => existsSync(join(entry.dir, 'previews', `${sc}.mp4`)));
      const audits = audited();
      return send(res, 200, {...styleSummary(entry, audits.get(entry.id)), spec: entry.spec, text: existsSync(md) ? readFileSync(md, 'utf8') : '', clips, audit: audits.get(entry.id)});
    }
    return false;
  }},
];
