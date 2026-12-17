// Stand-ins for the two monodot.js exports the charts use, so the studio needs only the chart modules.
// Kept by hand (scripts/vendor-monodot-charts.mjs does not overwrite this file).
import * as React from 'react';

const strings = {
  tableView: 'Table', viewOf: (kind) => ` view of ${kind}`, lineChart: 'line chart', areaChart: 'area chart', barChart: 'bar chart', donutChart: 'donut chart',
  chartKind: (kind) => `${kind.charAt(0).toUpperCase()}${kind.slice(1)}.`, highlighted: (label) => ` Highlighted: ${label}.`, item: 'Item', value: 'Value', share: 'Share', total: 'Total', other: 'Other',
};
export const useStrings = () => strings;

/** The chart's "Table" view: a plain studio table. */
export function Table({columns, rows, caption, rowKey = 'id', className}) {
  const h = React.createElement;
  const cell = (r, c) => h('td', {key: c.key, className: c.numeric ? 'num' : undefined}, c.render ? c.render(r) : String(r[c.key] ?? ''));
  const head = h('thead', null, h('tr', null, columns.map((c) => h('th', {key: c.key, className: c.numeric ? 'num' : undefined}, c.label))));
  const body = h('tbody', null, rows.map((r, i) => h('tr', {key: r[rowKey] ?? i}, columns.map((c) => cell(r, c)))));
  const table = h('table', {className: ['t', className].filter(Boolean).join(' ')}, h('caption', {className: 'sr'}, caption), head, body);
  return h('div', {style: {overflowX: 'auto'}}, table);
}
