/** Templates in the studio: checked on save, shown with a picture, set up in a video. */
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {platformLibrary} from '../../src/library/library';
import type {TemplateSummary} from '../../src/studio/api-types';
import {styleIdOf} from '../../src/styles/aliases';
import {choiceProblems, readChoices} from '../../src/templates/choices';
import {TEMPLATE_FILE} from '../../src/templates/templates';
import type {Ctx} from '../studio-chat';
import {HttpError} from './http';
import {tools} from './jobs';
import {styleSpecs} from './styles';
import {PLATFORM} from './workspace';

/** A template names only what the libraries have: a wrong name is caught when it is saved, not when a video starts. */
export const checkChoices = (text: string) => { const bad = choiceProblems(readChoices(text), platformLibrary(PLATFORM)); if (bad.length) throw new HttpError(400, bad.join('; ')); };

/** A template without pictures of its own shows its style's poster. */
export const withPoster = <T extends TemplateSummary>(t: T): T => {
  const file = t.previews.length || !t.choices.style ? undefined : styleSpecs().get(styleIdOf(t.choices.style))?.preview?.poster;
  return file ? {...t, poster: {style: styleIdOf(t.choices.style!), file}} : t;
};

/** A video's copy of its template, if it has one. */
export const templateText = (vdir: string) => { try { return readFileSync(join(vdir, TEMPLATE_FILE), 'utf8'); } catch { return undefined; } };
const SETUP_LABEL = 'Set up the format and style';
/** That job is on it now: a change waits, so none is half taken. */
export const settingUp = (c: Ctx) => tools.list(c.root, c.ch, c.slug).some((j) => j.label === SETUP_LABEL && (j.status === 'running' || j.status === 'queued'));
/** Sets up what a video is made with (format, style, host, no music), in one job so they never race. */
export const applyTemplate = (c: Ctx) => tools.start({...c, label: SETUP_LABEL, args: ['explainer', 'template', c.slug, '--apply']});
