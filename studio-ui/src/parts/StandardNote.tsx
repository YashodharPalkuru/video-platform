/** The visual standard result of the latest render: pass, or what failed per language. Approve stays off while it fails. */
import {Alert, Text} from '@studio/monodot-react';
import type {StepStandard} from '../../../src/studio/api-types';
import {langName} from '../format';

export const standardBlock = (s?: StepStandard) => (s && !s.ok ? 'The render is below the visual standard. Fix the video and render again.' : undefined);

export function StandardNote({standard}: {standard?: StepStandard}) {
  if (!standard) return null;
  const v = standard.results[0]?.version;
  if (standard.ok) return <Text variant="body-s" tone="secondary">Visual standard{v ? ` v${v}` : ''}: passes ({standard.results.map((r) => langName(r.lang)).join(', ')})</Text>;
  return (
    <Alert variant="error" title={`Below the visual standard${v ? ` v${v}` : ''}: can't approve yet`}>
      <ul className="st-fails">
        {standard.results.filter((r) => !r.ok).map((r) => <li key={r.lang}><strong>{langName(r.lang)}</strong> ({r.mode}): {r.fails.join(' · ')}</li>)}
      </ul>
    </Alert>
  );
}
