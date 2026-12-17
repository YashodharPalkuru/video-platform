import type * as React from 'react';
export type Dom<P, E extends Element = HTMLElement> = P & Omit<E extends SVGElement ? React.SVGAttributes<E> : React.HTMLAttributes<E>, keyof P> & React.RefAttributes<E>;
export declare const useStrings: () => Record<string, any>;
export declare function Table(p: {columns: {key: string; label: string; numeric?: boolean; render?: (r: any) => React.ReactNode}[]; rows: any[]; caption?: React.ReactNode; rowKey?: string; className?: string}): React.ReactElement;
