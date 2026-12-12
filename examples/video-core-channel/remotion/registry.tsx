import {z} from 'zod';
import {Title, BigNumber, BarChart, Rows, Breath} from '@studio/video-core';
import {msTimes} from '@studio/video-platform/render';
const at = z.union([z.number(), z.string()]).optional();
const box = z.object({x: z.number().optional(), y: z.number().optional(), w: z.number().optional(), h: z.number().optional()}).optional();
export const registry = {
  Title: {component: msTimes(Title), props: z.object({kicker: z.string().optional(), text: z.string(), accent: z.string().optional(), align: z.enum(['left', 'center']).optional(), at, box}).strict()},
  BigNumber: {component: msTimes(BigNumber), props: z.object({value: z.number(), decimals: z.number().int().optional(), suffix: z.string().optional(), label: z.string().optional(), align: z.enum(['left', 'center']).optional(), at, box}).strict()},
  BarChart: {component: msTimes(BarChart), props: z.object({title: z.string().optional(), bars: z.array(z.object({label: z.string(), value: z.number()})), at, box}).strict()},
  Rows: {component: msTimes(Rows), props: z.object({title: z.string().optional(), rows: z.array(z.object({label: z.string(), value: z.string().optional(), highlight: z.boolean().optional(), cue: z.string().optional()})), at, box}).strict()},
  Breath: {component: msTimes(Breath), props: z.object({text: z.string(), at, box}).strict()},
};
