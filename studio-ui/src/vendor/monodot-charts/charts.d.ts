// Copied from design-studio packages/react/src/charts.d.ts @ 577e355 by scripts/vendor-monodot-charts.mjs. Do not edit here.
import type * as React from 'react';
import type { Dom } from './shim.js';
export type Series = { key: string; label: string };
type Common = {
  /** Visible caption; also the table caption. */
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Value formatter for axis, labels and table. Default: Indian grouping, 1 decimal. Try formatCompactINR (axis ticks then share one unit, e.g. ₹0.5 L … ₹2 L). */
  format?: (v: number) => string;
  /** Show the Table/Chart switch (default true). */
  table?: boolean;
  className?: string;
};
type XY<R> = Common & {
  data: R[];
  /** Key of the category / x value in each row. */
  x: keyof R & string;
  /** Header of the x column in the table view. */
  xLabel?: string;
  series: Series[];
  xFormat?: (v: any) => string;
  height?: number;
  /** 'auto': grey ramp up to 3 series, categorical above. */
  palette?: 'auto' | 'mono' | 'categorical';
};
export declare function LineChart<R extends Record<string, any>>(p: Dom<XY<R> & { area?: boolean; zero?: boolean; /** series key drawn in the one red */ highlight?: string; markers?: 'auto' | boolean }, HTMLElement>): React.ReactElement;
export declare function AreaChart<R extends Record<string, any>>(p: Dom<XY<R> & { zero?: boolean; highlight?: string; markers?: 'auto' | boolean }, HTMLElement>): React.ReactElement;
export declare function BarChart<R extends Record<string, any>>(p: Dom<XY<R> & { orientation?: 'vertical' | 'horizontal'; /** category (x value) drawn in red; single series */ highlight?: any; /** series key drawn in red */ highlightSeries?: string; valueLabels?: 'auto' | boolean }, HTMLElement>): React.ReactElement;
export declare function DonutChart(p: Dom<Common & { data: { label: string; value: number }[]; /** label drawn in red, others grey */ highlight?: string;
  /** 'mono' (default): slices largest first on the grey sequential ramp. 'categorical': hues, only when slice identity must match another chart (ignored with highlight). */ palette?: 'mono' | 'categorical'; centerLabel?: string; centerValue?: React.ReactNode; size?: number; /** slices before folding into Other (default 6) */ max?: number; otherLabel?: string }, HTMLElement>): React.ReactElement;
export declare function Sparkline(p: Dom<{ data: number[]; /** Accessible name, e.g. "Net worth, last 12 months" */ label: string; width?: number | 'fill'; height?: number; area?: boolean; format?: (v: number) => string; highlightLast?: boolean; className?: string }, SVGSVGElement>): React.ReactElement;
export * from './chart.js';
