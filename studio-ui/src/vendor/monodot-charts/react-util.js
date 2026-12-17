// Copied from design-studio packages/react/src/react-util.js @ 577e355 by scripts/vendor-monodot-charts.mjs. Do not edit here.
// Internal helpers shared by the component modules. Not part of the public API.
import * as React from 'react';

// Refs and extra props. Every component forwards `ref` (React 18 needs forwardRef; React 19 keeps working) to its main element:
// the native control for form fields, the trigger button for Menu and Popover, the <dialog> for Dialog and Sheet, else the root.
// Other props (id, data-*, aria-*, style, event handlers) land on that same element. className and style merge with the component's own.
export const fwd = (fn) => { const C = React.forwardRef((p, ref) => fn(ref ? { ...p, ref } : p)); C.displayName = fn.name; return C; };
export const setRef = (r, v) => { if (typeof r === 'function') r(v); else if (r) r.current = v; };
// One callback ref that feeds several refs (a component's own ref plus the caller's).
export const useMergedRef = (...refs) => React.useCallback((v) => refs.forEach((r) => setRef(r, v)), refs); // eslint-disable-line react-hooks/exhaustive-deps
// Joins aria-describedby id lists (the caller's ids first, then the component's), dropping blanks and repeats.
export const joinIds = (...ids) => [...new Set(ids.filter(Boolean).join(' ').split(/\s+/).filter(Boolean))].join(' ') || undefined;
export const withStyle = (rest, own) => (rest && rest.style ? { ...own, ...rest.style } : own);
// For components whose own props include on* callbacks that are not DOM events (DataTable, charts): only the plain
// attributes pass through (id, style, title, lang, dir, hidden, data-*, aria-*).
const PLAIN = ['id', 'style', 'title', 'lang', 'dir', 'hidden'];
export const domProps = (p) => { const r = {}; for (const k in p) if (PLAIN.includes(k) || k.startsWith('data-') || k.startsWith('aria-')) r[k] = p[k]; return r; };
