/**
 * A platform module registers itself here, so adding a tool never edits a shared list.
 *
 * Put `src/<id>/module.ts` (default export `defineModule({...})`) next to the module's code, and, if it owns a
 * channel.yaml section, `src/<id>/config.ts` exporting `channelConfig` (a zod schema; key in channel.yaml = <id>).
 * `npm run modules` writes the two generated lists (src/modules.gen.ts, src/schema/config.gen.ts) and the README
 * modules table; CI and `npm test` fail if they are stale. See docs/contributing.md.
 *
 * From the manifest the platform derives: `vp <command>` routing and help (cli/vp.ts), studio panels
 * (cli/studio/panels.ts), and the README table. Node-only (panels read files); config.ts stays zod-only so the channel
 * schema can load anywhere.
 */
import type {StudioExtension} from './studio/extension';

export type CommandDef = {
  /** `vp <name>`. Must be unique across modules (a test checks). */
  name: string;
  /** File under cli/ that runs it, without extension, e.g. "qa" for cli/qa.ts. It reads process.argv as if run directly. */
  file: string;
  /** Help lines, each starting with `vp <name>` (shown by `vp help` and `vp <name> --help`). */
  usage: string[];
  /** The command prints its own usage for --help (vp.ts passes --help through). */
  ownHelp?: boolean;
  /** Arguments put before the user's (e.g. `vp check` runs cli/facts.ts as `facts check ...`). */
  prepend?: string[];
};

export type VpModule = {
  /** Folder name under src/ (also the channel.yaml key of its config section). */
  id: string;
  /** Row title in the README modules table. */
  title: string;
  /** Where it lives, for the README (code paths, commands). */
  where: string;
  /** One paragraph: what it does. */
  summary: string;
  docs?: string;
  /** Core pipeline (engine): listed in the README's fixed core table, not the generated modules table. */
  core?: boolean;
  /** Position in help and tables (lower first). */
  order?: number;
  commands?: CommandDef[];
  /** Panels in `vp studio`. */
  studio?: StudioExtension;
};

export const defineModule = (m: VpModule) => m;
