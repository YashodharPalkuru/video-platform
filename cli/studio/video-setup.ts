/** What a video is made with, and the suggestion of what would suit it (the Set-up panel). */
import {existsSync} from 'node:fs';
import type {VideoSetup} from '../../src/studio/api-types';
import {readTemplate, choiceSources, videoChoices, videoTemplate} from '../../src/templates/templates';
import {channelChoices} from '../../src/templates/defaults';
import {Fit, FIT_FILE} from '../../src/templates/fit';
import type {Ctx} from '../studio-chat';
import {at, files, mtime, readJson} from './files';
import {FIT_LABEL, tools} from './jobs';
import {settingUp} from './templates';
import {PLATFORM, WS_DIR} from './workspace';

const dirOf = (c: Ctx) => at(c.root, files(c.root, c.ch, c.slug).dir);
const readFitFile = (c: Ctx): Fit | undefined => Fit.safeParse(readJson(`${dirOf(c)}/${FIT_FILE}`)).data;
const fitting = (c: Ctx) => tools.list(c.root, c.ch, c.slug).some((j) => j.label === FIT_LABEL && (j.status === 'running' || j.status === 'queued'));

export const setupView = (c: Ctx): VideoSetup => {
  const vdir = dirOf(c), id = videoTemplate(vdir), fit = readFitFile(c);
  return {...(id ? {template: {id, title: readTemplate(WS_DIR, id, PLATFORM)?.title ?? id}} : {}), choices: videoChoices(vdir, channelChoices(c.ch.explainer)), from: choiceSources(vdir), ...(fit ? {fit} : {}), ...(fitting(c) ? {fitting: true} : {}), ...(settingUp(c) ? {settingUp: true} : {})};
};

/** Work out what fits, in the background: the video never waits for it. */
export const suggestSetup = (c: Ctx) => { if (!fitting(c)) tools.start({...c, label: FIT_LABEL, args: ['explainer', 'fit', c.slug]}); };
/** Look again when there is more to read, unless the pictures are being made: a topic, where there was only a wish for ideas; the story, where there was only a topic. */
export const suggestAgain = (c: Ctx) => {
  const f = files(c.root, c.ch, c.slug), fit = readFitFile(c);
  if (fit?.from !== 'topic' || existsSync(at(c.root, f.shots))) return;
  if (existsSync(at(c.root, f.story)) || (fit.open && mtime(at(c.root, f.brief)) > Date.parse(fit.at))) suggestSetup(c);
};
