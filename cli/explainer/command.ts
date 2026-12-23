/**
 * What a `vp explainer` command is. One command = one object of this type in cli/explainer/commands/, listed in
 * COMMANDS (cli/explainer/index.ts): nothing else has to change to add one.
 */
import {readFileSync} from 'node:fs';
import type {VideoContext} from './video';

export type Command = {
  name: string;
  /** Its lines in `vp explainer --help`. */
  usage: string[];
  /** Options that take a value (`--only s01`), without the dashes; every other option is a switch. */
  valued?: string[];
  /** The first argument: a video's slug (default), or a text (`sample`). */
  takes?: 'video' | 'text';
  run: (c: VideoContext) => void | Promise<void>;
};

/** Stops with a message for the person, never a stack trace. */
export function die(m: string): never { console.error(m); process.exit(1); }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const readJson = (p: string): any => JSON.parse(readFileSync(p, 'utf8'));

export type Args = {
  sub: string;
  /** The value after `--k`, the values of every `--k`, and whether `--k` is there. */
  arg: (k: string) => string | undefined; many: (k: string) => string[]; flag: (k: string) => boolean;
  /** Everything that is not an option or an option's value. */
  pos: string[];
};
export const parseArgs = ([sub, ...rest]: string[], valued: Iterable<string>): Args => {
  const takesValue = new Set([...valued].map((k) => `--${k}`));
  return {
    sub,
    arg: (k) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : undefined; },
    many: (k) => rest.flatMap((a, i) => (a === `--${k}` && rest[i + 1] ? [rest[i + 1]] : [])),
    flag: (k) => rest.includes(`--${k}`),
    pos: rest.filter((a, i) => !a.startsWith('--') && !takesValue.has(rest[i - 1])),
  };
};
