import {z} from 'zod';
import {Title, BigNumber, BarChart} from '@studio/video-core';
import {msTimes} from '@studio/video-platform/render';
const at = z.union([z.number(), z.string()]).optional();
export const registry = {
  Title: {component: msTimes(Title), props: z.object({kicker: z.string().optional(), text: z.string(), accent: z.string().optional(), at}).strict()},
  BigNumber: {component: msTimes(BigNumber), props: z.object({value: z.number(), suffix: z.string().optional(), label: z.string().optional(), at}).strict()},
  BarChart: {component: msTimes(BarChart), props: z.object({title: z.string().optional(), bars: z.array(z.object({label: z.string(), value: z.number()})), at}).strict()},
};
