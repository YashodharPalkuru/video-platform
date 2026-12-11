// Minimal registry for engine tests: prop schemas only (components are not rendered in node tests).
import {z} from 'zod';
import {TimeRef} from '../../src/schema/storyboard';
import type {Registry} from '../../src/engine/validate';

const at = TimeRef.optional();
const str = z.string().min(1);
const none = () => null;

export const registry: Registry = {
  Title: {component: none, props: z.object({kicker: str.optional(), title: str, sub: str.optional(), at, accentWord: str.optional()}).strict()},
  BarChart: {
    component: none,
    props: z.object({title: str.optional(), unit: z.string().optional(), bars: z.array(z.object({label: str, value: z.number(), valueLabel: str.optional(), highlight: z.boolean().optional(), at}).strict()).min(1).max(8), at, highlightAt: at}).strict(),
  },
};
