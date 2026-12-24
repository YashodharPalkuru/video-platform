/** Every `vp explainer` command, in help order. A new one is a file in commands/ and an entry here. */
import {audit} from './commands/audit';
import {build, endCardOnly, previews, sheet} from './commands/build';
import {check, keep} from './commands/check';
import {fit} from './commands/fit';
import {host} from './commands/host';
import {image, images} from './commands/images';
import {music} from './commands/music';
import {opening} from './commands/opening';
import {scenes} from './commands/scenes';
import {shorts} from './commands/shorts';
import {sing} from './commands/sing';
import {status} from './commands/status';
import {format, style} from './commands/style';
import {template} from './commands/template';
import {sample, times, voice} from './commands/voice';
import type {Command} from './command';

export const COMMANDS: Command[] = [status, template, fit, style, format, check, keep, sample, voice, sing, host, times, image, images, previews, sheet, music, scenes, opening, audit, build, endCardOnly, shorts];

export const help = (commands: Command[] = COMMANDS) => [
  "The explainer tools: the boring, exact work under the studio's chat (Claude decides, these do).",
  ...commands.flatMap((c) => c.usage).map((x) => `  ${x}`),
  '  vp explainer setup                           the Python it needs (Pillow), in a private folder',
].join('\n');
