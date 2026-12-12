/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';
import {costs} from './panel';

export default defineModule({
  id: 'ledger',
  title: 'Cost ledger',
  where: '`src/ledger`, `vp ledger`',
  order: 55,
  docs: 'docs/queue-and-costs.md',
  summary: 'every paid call and render in one ledger; reports in ₹ and USD; money caps (`budget.spend`) on top of credit caps',
  commands: [
    {name: 'ledger', file: 'costs', usage: ['vp ledger [--by slug,provider] [--month 2026-12] | add | prices   costs in ₹ and USD, caps used']},
  ],
  studio: costs,
});
