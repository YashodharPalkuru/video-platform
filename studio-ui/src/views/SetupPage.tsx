/** Setup: is this computer ready? Each check shows what was found and the exact fix; "Check again" after fixing. */
import {useCallback, useEffect, useState} from 'react';
import {Alert, Button, Icon, Skeleton, Text} from '@studio/monodot-react';
import type {SetupCheck, SetupInfo} from '../../../src/studio/api-types';
import {api} from '../api';

export function SetupChecks({compact, onReady}: {compact?: boolean; onReady?: (ready: boolean) => void}) {
  const [info, setInfo] = useState<SetupInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async (fresh?: boolean) => {
    setBusy(true);
    try { const i = await api.setup(fresh); setInfo(i); setErr(null); onReady?.(i.checks.every((c) => c.ok || !c.required)); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }, [onReady]);
  useEffect(() => { load(); }, [load]);
  if (err) return <Alert variant="error" title="Could not run the checks">{err}</Alert>;
  if (!info) return <Skeleton height={160} />;
  const todo = info.checks.filter((c) => !c.ok);
  const blocking = todo.filter((c) => c.required);
  return (
    <section className="st-stack" aria-label="Setup checks">
      <div className="st-row st-wrap">
        <Text variant="body-s" tone="secondary" className="st-grow">
          {blocking.length ? `${blocking.length} required item${blocking.length > 1 ? 's' : ''} to fix before Claude can work on videos.`
            : todo.length ? `Ready: Claude is signed in${compact ? '' : ' and every required tool is here'}. Optional items below help with some tools.` : 'Everything is ready: Claude is signed in and every tool is here.'}
        </Text>
        <Button size="sm" variant="secondary" icon="refresh-cw" loading={busy} onClick={() => load(true)}>Check again</Button>
      </div>
      <ul className="st-checks">
        {(compact ? info.checks.filter((c) => !c.ok) : info.checks).map((c) => <CheckRow key={c.id} c={c} />)}
      </ul>
      {!compact && <Text variant="caption" tone="secondary">Workspace {info.workspace} · video-platform {info.platformVersion}</Text>}
    </section>
  );
}

function CheckRow({c}: {c: SetupCheck}) {
  return (
    <li className={`st-check ${c.ok ? 'is-ok' : c.required ? 'is-blocking' : 'is-optional'}`}>
      <Icon name={c.ok ? 'circle-check' : c.required ? 'circle-x' : 'info'} size="sm" label={c.ok ? 'OK' : c.required ? 'Needs fixing' : 'Optional'} />
      <div className="st-check-body">
        <div className="st-row st-wrap"><Text variant="label">{c.label}</Text>{!c.required && <Text variant="caption" tone="secondary">optional</Text>}</div>
        {c.detail && <Text variant="body-s" tone="secondary">{c.detail}</Text>}
        {!c.ok && c.fix && <FixLine text={c.fix} command={c.command} />}
      </div>
    </li>
  );
}

/** The fix in words, and its command in a copyable box when it has one. */
function FixLine({text, command}: {text: string; command?: string}) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="st-fix">
      <Text variant="body-s">{text}</Text>
      {command && (
        <div className="st-row">
          <code className="st-cmd">{command}</code>
          <Button size="sm" variant="ghost" icon={copied ? 'check' : 'copy'} onClick={() => { navigator.clipboard?.writeText(command); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? 'Copied' : 'Copy'}</Button>
        </div>
      )}
    </div>
  );
}

export function SetupPage() {
  return (
    <div className="st-page st-narrow">
      <header className="st-head-title">
        <Text variant="caption" tone="secondary">Studio</Text>
        <Text as="h1" variant="headline-m">Setup</Text>
        <Text variant="body" tone="secondary">What this computer needs to make videos. Claude uses your Claude subscription login; no API key is needed.</Text>
      </header>
      <SetupChecks />
    </div>
  );
}
