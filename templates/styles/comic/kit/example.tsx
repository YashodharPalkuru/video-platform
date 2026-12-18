/* An example comic scene: copy it for a new shot. One big panel, a caption on the first spoken word, the key words
   lettered as they are said, a burst on the punchline, and a slow page zoom so something always moves. */
import React from 'react';
import {Burst, Cap, INK, Page, Panel, PAPER, PH, PW, PX, PY, IW, IH, RED, Say, WHITE} from './kit';
import {ease, smooth, useDuration, useT, useWhen} from './time';

const Example: React.FC = () => {
  const t = useT(), D = useDuration(), when = useWhen();
  const tA = when('every', 0, 0, 0.4), tB = when('shot', 0, 0, 1.4), tC = when('comic', 0, 0, 2.6);
  return (
    <Page zoom={1 + 0.03 * smooth(t / D)}>
      <Panel x={PX} y={PY} w={PW} h={PH} t={t} from="none" bg={PAPER}>
        <rect width={IW} height={IH} fill="url(#dotN)" opacity={0.2} />
        <Say x={IW / 2} y={IH * 0.42} text="EVERY SHOT" size={150} p={ease((t - tB) / 0.3)} />
        <Burst x={IW / 2} y={IH * 0.72} rx={330} ry={120} p={ease((t - tC) / 0.3)} fill={RED} seed={4} />
        <Say x={IW / 2} y={IH * 0.72} text="A COMIC!" size={110} p={ease((t - tC) / 0.3)} fill={WHITE} stroke={INK} />
      </Panel>
      <svg width={1920} height={1080} style={{position: 'absolute', left: 0, top: 0}}>
        <Cap x={PX + 420} y={PY + 10} text="THE FORMAT" t={t} on={tA} />
      </svg>
    </Page>
  );
};

export const SCENES: Record<string, React.FC> = {'comic-example': Example};
