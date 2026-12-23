/** Styles for the gallery and for the Shots step. */
import {kitMissing, scenesDir} from '../../src/scaffold/scenes';
import {applyShotStyles, type ShotStyleChanges, shotStylesView} from '../../src/studio/shot-styles';
import {styleIdOf} from '../../src/styles/aliases';
import {type StyleAudit, topFixes} from '../../src/styles/audit';
import {loadStylesLenient} from '../../src/styles/library';
import type {Style} from '../../src/styles/spec';
import {stylesFor} from '../../src/templates/choices';
import type {Ctx} from '../studio-chat';
import {at, files, readJson} from './files';
import {HttpError} from './http';
import {templateText} from './templates';
import {PLATFORM} from './workspace';

export const styleSpecs = () => new Map(loadStylesLenient(PLATFORM).styles.filter((x) => !x.problems.length).map((x) => [x.id, x.spec]));

/** The Shots step's style picks for a video; `changes` shows what they would do before anything is written. */
export const shotStyles = (c: Ctx, changes?: ShotStyleChanges) => {
  const f = files(c.root, c.ch, c.slug), list = readJson(at(c.root, f.shots));
  if (!Array.isArray(list?.shots) || !list.shots.length) throw new HttpError(409, 'this video has no shot list yet');
  const styles = styleSpecs();
  // A video from before styles existed names its style in format.json.
  const old = readJson(at(c.root, f.format))?.id as string | undefined;
  const base = (readJson(at(c.root, f.style))?.id as string | undefined) ?? (old && styles.has(styleIdOf(old)) ? old : undefined);
  if (!base) throw new HttpError(409, 'this video has no style yet: pick one with the lead first');
  let r: ReturnType<typeof applyShotStyles>;
  try { r = applyShotStyles(list.shots, base, changes ?? {}, styles); } catch (e) { throw new HttpError(400, (e as Error).message); }
  const fmt = readJson(at(c.root, f.format)) ?? undefined, times = (readJson(at(c.root, f.times)) ?? []) as [string, number, number][];
  return {view: shotStylesView({shots: r.shots as never, base, styles: [...styles.values()], channel: stylesFor(c.ch.explainer.style, templateText(at(c.root, files(c.root, c.ch, c.slug).dir))), noKit: kitMissing(scenesDir(c.root, c.ch)), ...(fmt?.guests ? {format: fmt} : {}), times: new Map(times.map(([id, a, b]) => [id, [a, b] as const]))}),
    base, styles, changed: r.changed, file: at(c.root, f.shots), list: {...list, shots: r.shots}};
};

/** A style as the gallery lists it (StyleSummary in api-types). */
export const styleSummary = (e: {id: string; spec: Style; problems: string[]}, a?: StyleAudit) => ({
  id: e.id, title: e.spec.title, summary: e.spec.summary, ...(e.spec.family ? {family: e.spec.family} : {}), bestFor: e.spec.bestFor, needs: e.spec.needs, uses: e.spec.uses,
  render: e.spec.render, palette: Object.values(e.spec.palette ?? {}).slice(0, 6), signatures: e.spec.signatures.map((x) => ({id: x.id, fits: x.fits})),
  ...(e.spec.preview ? {preview: e.spec.preview} : {}), problems: e.problems,
  ...(a ? {audit: {score: a.score, files: a.files, status: a.status, ...(a.look !== undefined ? {look: a.look} : {}), ...(topFixes(a, 1)[0] ? {top: topFixes(a, 1)[0].fix} : {})}} : {}),
});
