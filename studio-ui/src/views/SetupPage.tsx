/** Setup: is this computer ready? Each check shows what was found and the exact fix; "Check again" after fixing. */
import {useCallback, useEffect, useState} from 'react';
import {Alert, Button, Icon, Skeleton, Text} from '../ui';
import type {RemoteInfo, SetupCheck, SetupInfo} from '../../../src/studio/api-types';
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
      <Devices />
    </div>
  );
}

/**
 * Phones and tablets: the studio stays on this computer (Claude, renders, voices); other devices open it in a browser
 * and can install it as an app. Tailscale (--remote) is the recommended way; same Wi-Fi (--lan) is the quick one.
 */
export function Devices() {
  const [info, setInfo] = useState<RemoteInfo | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api.remote().then(setInfo, (e) => setErr((e as Error).message)); }, []);
  return (
    <section className="st-stack" aria-labelledby="st-devices-h">
      <Text as="h2" variant="title" id="st-devices-h">Phones and tablets</Text>
      {err ? <Alert variant="error" title="Could not read the phone settings">{err}</Alert> : !info ? <Skeleton height={120} /> : <DevicesBody info={info} />}
    </section>
  );
}

const INSTALL_HINT = 'To install it as an app: iPhone and iPad, Safari > Share > Add to Home Screen. Android, Chrome menu > Install app. Windows and Mac, the install icon in the Chrome or Edge address bar.';

function Qr({svg, label}: {svg: string; label: string}) {
  return <div className="st-qr" role="img" aria-label={label} dangerouslySetInnerHTML={{__html: svg}} />;
}

function DevicesBody({info}: {info: RemoteInfo}) {
  if (info.mode === 'local') return (
    <div className="st-stack">
      <Text variant="body-s" tone="secondary">The studio only answers this computer now. Claude, renders and voices always run here; a phone or tablet opens the studio in its browser and can install it as an app.</Text>
      <Text variant="label">Recommended: Tailscale (works anywhere, private, https)</Text>
      <FixLine text="1. Install Tailscale on this computer and on your phone, and sign in to both with the same account." />
      <FixLine text="2. Restart the studio with:" command={info.commands.remote} />
      <FixLine text="3. The terminal shows the phone address and a QR code (the first time, it also shows one tailscale command to run)." />
      <Text variant="label">Quick: same Wi-Fi (home network you trust)</Text>
      <FixLine text="Restart with this, then scan the pairing QR code on this page with your phone:" command={info.commands.lan} />
    </div>
  );
  if (info.mode === 'tailscale') return (
    <div className="st-devices">
      {info.served ? <Qr svg={info.qr} label={`QR code for ${info.url}`} /> : null}
      <div className="st-stack">
        <Text variant="body-s">{info.served ? 'On your phone (Tailscale connected), scan the code or open:' : 'Almost there: publish the studio to your tailnet once, on this computer:'}</Text>
        {info.served ? <code className="st-cmd">{info.url}</code> : <FixLine text="Run in a terminal (it keeps working after restarts):" command={info.command} />}
        <Text variant="caption" tone="secondary">Allowed tailnet logins: {info.users.join(', ')}. Others are refused. Add one with --allow-user.</Text>
        <Text variant="caption" tone="secondary">{INSTALL_HINT}</Text>
      </div>
    </div>
  );
  return (
    <div className="st-devices">
      {info.qr ? <Qr svg={info.qr} label="Pairing QR code" /> : null}
      <div className="st-stack">
        <Text variant="body-s">{info.pair ? 'Scan with the phone camera, on the same Wi-Fi, to pair it once.' : 'This device is paired.'} Address: {info.urls.join(', ') || 'no Wi-Fi address found'}</Text>
        <Alert variant="warning" title="Plain http on your Wi-Fi">Anyone on this network can see the traffic. Use it at home; use Tailscale (vp studio --remote) anywhere else. Unpair every device with vp studio --lan --new-pairing.</Alert>
        <Text variant="caption" tone="secondary">{INSTALL_HINT} Android installs need https (Tailscale); on Wi-Fi it adds a shortcut.</Text>
      </div>
    </div>
  );
}
