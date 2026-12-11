// Writes schema/storyboard.schema.json + schema/components.schema.json for this channel (its registry's components),
// for editors and the script/visuals skills. Run from the channel root: vp schema
import {mkdirSync, writeFileSync} from 'node:fs';
import {z} from 'zod';
import {Storyboard} from '../src/schema/storyboard';
import {loadChannel, loadRegistry} from './channel';
const ch = loadChannel();
const registry = await loadRegistry(ch);
mkdirSync('schema', {recursive: true});
const js = z.toJSONSchema(Storyboard, {io: 'input', unrepresentable: 'any'}) as Record<string, any>;
js.title = `${ch.name} storyboard v1`;
js.properties.scenes.items.properties.component = {type: 'string', enum: Object.keys(registry), description: 'Component from the channel registry'};
writeFileSync('schema/storyboard.schema.json', JSON.stringify(js, null, 2));
const props = Object.fromEntries(Object.entries(registry).map(([k, v]) => [k, z.toJSONSchema(v.props, {io: 'input', unrepresentable: 'any'})]));
writeFileSync('schema/components.schema.json', JSON.stringify(props, null, 2));
console.log('wrote schema/storyboard.schema.json and schema/components.schema.json');
