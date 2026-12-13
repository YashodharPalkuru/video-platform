/** Asset generator in vp studio: the channel's line-art icons and diagrams, drafts with their check result, and per video the icon names nothing provides. */
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {defineExtension, type PanelAction, type PanelContext, type Section} from '../studio/extension';
import {AssetStore} from './store';
import {assetRefs, missingAssets} from './missing';

const storeOf = ({root, channel}: PanelContext) => new AssetStore(join(root, channel.assets.dir), channel.assets);
const rel = ({channel}: PanelContext, f: string) => `${channel.assets.dir}/${f}`;

/** Kit names come from the channel registry's optional `iconNames` export. */
async function kitNames({root, channel}: PanelContext): Promise<string[] | null> {
  const file = join(root, channel.remotion.registry);
  if (!existsSync(file)) return null;
  try { const mod = await import(pathToFileURL(file).href); return Array.isArray(mod.iconNames) ? mod.iconNames.map(String) : null; } catch { return null; }
}

const HOW = 'Missing icons are drawn by Claude with the **video-assets** skill (or by hand): `vp asset new <name> --desc "..."`, draw `assets/drafts/<name>.svg`, then check, look at the sheet and save here.';

export const assets = defineExtension({
  id: 'assets',
  description: 'Line-art icons and diagrams: drafts with check results, contact sheet, missing icons per video',
  panels: [
    {id: 'library', title: 'Assets', icon: 'image', scope: 'channel', order: 60, at: 'library'},
    {id: 'missing', title: 'Icons', icon: 'image', scope: 'video', order: 57, at: 'visuals'},
  ],
  view: async (panel, ctx) => {
    const store = storeOf(ctx);
    if (panel === 'missing') {
      const sb = join(ctx.root, ctx.channel.paths.videos, ctx.slug!, 'storyboard.json');
      if (!existsSync(sb)) return {sections: [{kind: 'alert', text: 'No storyboard yet: icon names are checked once storyboard.json exists.', variant: 'info'}]};
      const refs = assetRefs(JSON.parse(readFileSync(sb, 'utf8')), ctx.channel.assets.refs);
      const kit = await kitNames(ctx);
      const known = new Set([...Object.keys(store.index()), ...(kit ?? [])]);
      const miss = missingAssets(refs, known);
      const sections: Section[] = [
        {kind: 'stats', items: [{label: 'Icon references', value: refs.length}, {label: 'Missing', value: miss.length, hint: kit ? 'not in kit or channel' : 'kit names unknown'}]},
      ];
      if (!kit) sections.push({kind: 'alert', variant: 'info', text: 'The channel registry does not export iconNames, so kit icons are listed as missing. Add `export {ICON_NAMES as iconNames} from` the kit to the registry.'});
      sections.push({kind: 'table', caption: 'Icon names this storyboard uses that nothing provides', columns: [{key: 'name', label: 'Name'}, {key: 'scene', label: 'Scene'}, {key: 'where', label: 'Prop'}], rows: miss.map((m) => ({name: m.name, scene: m.scene, where: m.path})), empty: 'Every icon resolves'});
      if (miss.length) sections.push({kind: 'markdown', text: HOW});
      sections.push({kind: 'actions', items: [{id: 'missing', label: 'Check icon names', vp: ['asset', 'missing', '{slug}']}]});
      return {sections};
    }
    const saved = store.list(); const drafts = store.listDrafts();
    const checks = drafts.map((d) => { try { return {d, r: store.check(store.draft(d.name).svg, d.kind)}; } catch (e) { return {d, r: null, err: (e as Error).message}; } });
    const passing = checks.filter((c) => c.r?.ok);
    const sheet = existsSync(join(store.root, 'sheet.svg'));
    const actions: PanelAction[] = [
      {id: 'check', label: 'Check drafts', vp: ['asset', 'check'], ...(drafts.length ? {} : {disabled: 'No drafts'})},
      {id: 'sheet', label: 'Draw contact sheet', vp: ['asset', 'sheet', '--drafts'], primary: true, ...(saved.length || passing.length ? {} : {disabled: 'Nothing to show yet'})},
      ...passing.slice(0, 12).map((c) => ({id: `save-${c.d.name}`, label: `Save ${c.d.name}`, vp: ['asset', 'save', c.d.name], confirm: `Save ${c.d.name} into the channel library? Approve it on the contact sheet first.`})),
    ];
    return {sections: [
      {kind: 'stats', items: [
        {label: 'Icons', value: saved.filter((m) => m.kind === 'icon').length},
        {label: 'Diagrams', value: saved.filter((m) => m.kind === 'diagram').length},
        {label: 'Drafts', value: drafts.length, hint: `${passing.length} pass the check`},
      ]},
      // Actions first: the sheet is the review surface; single saved files are not shown one by one
      // (their ink is currentColor, which an <img> cannot inherit, so they read wrong on a dark page).
      {kind: 'actions', items: actions},
      ...(sheet ? [{kind: 'files' as const, title: 'Contact sheet', items: [{label: 'Contact sheet (light + dark, small sizes)', path: rel(ctx, 'sheet.svg'), kind: 'image' as const}]}] : []),
      {kind: 'table', title: 'Drafts', caption: 'Drafts and their check result', columns: [{key: 'name', label: 'Name'}, {key: 'kind', label: 'Kind'}, {key: 'result', label: 'Check'}, {key: 'first', label: 'First issue'}, {key: 'description', label: 'Shows'}],
        rows: checks.map(({d, r, err}) => {
          const e = r?.issues.filter((i) => i.level === 'error').length ?? 0; const w = r ? r.issues.length - e : 0;
          return {name: d.name, kind: d.kind, result: err ? 'unreadable' : e ? `${e} error${e > 1 ? 's' : ''}` : w ? `pass, ${w} warning${w > 1 ? 's' : ''}` : 'pass', first: err ?? (r?.issues[0] ? `${r.issues[0].code}: ${r.issues[0].msg}` : ''), description: d.description};
        }), empty: 'No drafts. Start one with vp asset new <name> --desc "..."'},
      {kind: 'table', title: 'Library', caption: 'Saved assets', columns: [{key: 'name', label: 'Name'}, {key: 'kind', label: 'Kind'}, {key: 'description', label: 'Shows'}, {key: 'author', label: 'Author'}, {key: 'updated', label: 'Updated (UTC)'}],
        rows: saved.map((m) => ({name: m.name, kind: m.kind, description: m.description, author: m.author, updated: m.updatedAt.slice(0, 16).replace('T', ' ')})), empty: 'No saved assets yet'},
      {kind: 'markdown', text: HOW},
    ]};
  },
});
