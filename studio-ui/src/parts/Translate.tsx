/**
 * Translate on request, for YouTube comments and the owner's replies. Nothing is translated until a click; text the
 * owner reads as is (Telugu or Devanagari letters, emoji) shows no button. See src/youtube/translate.ts.
 */
import {useState} from 'react';
import {api} from '../api';
import {errText, useStudio} from '../App';
import {ownerReads} from '../../../src/youtube/lang';

/** A comment's text, with a Translate button that shows its language and English under it. */
export function CommentText({channel, id, text, small}: {channel: string; id: string; text: string; small?: boolean}) {
  const {toast} = useStudio();
  const [t, setT] = useState<{name: string; english: string} | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (t) { setOpen(!open); return; }
    setBusy(true);
    try { setT(await api.yt.translate(channel, id, text)); setOpen(true); } catch (e) { toast(errText(e), true); } finally { setBusy(false); }
  };
  return (
    <div className={`tr${small ? ' sm' : ''}`}>
      <div className="tr-text">{text}</div>
      {ownerReads(text) ? null : <button type="button" className="tr-btn" disabled={busy} aria-expanded={open} onClick={() => void go()}>{busy ? 'Translating…' : open ? 'Hide translation' : 'Translate'}</button>}
      {open && t ? <div className="tr-en"><span className="tr-lang">{t.name} → English</span>{t.english}</div> : null}
    </div>
  );
}

/**
 * Under a reply box: Translate shows what the reply says in English (marked out of date after an edit), and Write in
 * English lets the owner type English and have Claude put it in the commenter's language. Nothing is sent from here.
 */
export function ReplyEnglish({channel, text, comment, setText, disabled}: {channel: string; text: string; comment: string; setText: (s: string) => void; disabled?: boolean}) {
  const {toast} = useStudio();
  const [mean, setMean] = useState<{of: string; english: string} | null>(null);
  const [eng, setEng] = useState<string | null>(null);
  const [busy, setBusy] = useState<'m' | 'w' | null>(null);
  const run = async (k: 'm' | 'w', f: () => Promise<void>) => { setBusy(k); try { await f(); } catch (e) { toast(errText(e), true); } finally { setBusy(null); } };
  const translate = () => run('m', async () => { const r = await api.yt.meaning(channel, text); setMean({of: text, english: r.text}); });
  const write = () => run('w', async () => {
    const r = await api.yt.toLanguage(channel, eng ?? '', comment);
    setText(r.text); setMean({of: r.text, english: eng ?? ''}); setEng(null);
  });
  const showTranslate = text.trim() && !ownerReads(text) && mean?.of !== text;
  return (
    <div className="tr-reply">
      {eng !== null ? (<>
        <label className="muted sm">Write your reply in English. Claude puts it in the commenter's language in the box above; you check it, then send.
          <textarea className="input" rows={2} style={{minHeight: 60, marginTop: 4}} value={eng} onChange={(e) => setEng(e.target.value)} />
        </label>
        <div className="row" style={{gap: 8}}>
          <button type="button" className="btn sm" disabled={!!busy || disabled || !eng.trim()} onClick={() => void write()}>{busy === 'w' ? 'Translating…' : 'Translate into their language'}</button>
          <button type="button" className="btn sm ghost" onClick={() => setEng(null)}>Cancel</button>
        </div>
      </>) : (
        <div className="row" style={{gap: 4}}>
          {showTranslate ? <button type="button" className="tr-btn" disabled={!!busy || disabled} onClick={() => void translate()}>{busy === 'm' ? 'Translating…' : mean ? 'Translate again' : 'Translate reply'}</button> : null}
          <button type="button" className="tr-btn" disabled={disabled} onClick={() => setEng('')}>Write in English</button>
        </div>
      )}
      {mean && mean.english ? <div className={`tr-en${mean.of !== text ? ' stale' : ''}`}><span className="tr-lang">Your reply in English{mean.of !== text ? ' · edited since' : ''}</span>{mean.english}</div> : null}
    </div>
  );
}
