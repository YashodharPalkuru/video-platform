/**
 * Licence policy for real media (photos, footage, GIFs, cutouts). Pure: no I/O.
 *
 * Every file a video shows has a record (record.ts) with one of these licences. `classify` decides:
 *   ok     use it (credit when `credit` is true)
 *   pause  a person must look before publish (share-alike, people, logos, realistic AI, rights to check)
 *   block  never in a video (non-commercial, no-derivatives, editorial-only, unknown)
 * Facts checked 12 Dec 2026 (docs/media.md has the sources): Pexels and Pixabay licences allow commercial use without
 * attribution (Pexels API terms ask for a credit link); Unsplash API guidelines require credit; NASA media is generally
 * not copyrighted but must not imply endorsement and its logos are restricted; Met Open Access and Smithsonian
 * Open Access are CC0; YouTube asks creators to disclose realistic synthetic or altered content.
 */
import {z} from 'zod';

export const LICENCES = ['PD', 'CC0', 'CC-BY', 'CC-BY-SA', 'CC-BY-NC', 'CC-BY-ND', 'NASA', 'Pexels', 'Pixabay', 'Unsplash', 'paid', 'own', 'AI', 'screenshot', 'rights-check', 'editorial', 'unknown'] as const;
export const Licence = z.enum(LICENCES);
export type Licence = z.infer<typeof Licence>;

export type Verdict = {status: 'ok' | 'pause' | 'block'; credit: boolean; reasons: string[]};

/** What the record says about the file beyond its licence. */
export type Facts = {
  licence: Licence;
  /** Recognisable people in the frame (model release / personality rights). */
  people?: boolean;
  /** Logos or trademarks shown prominently. */
  logos?: boolean;
  /** Made with an AI image or video model. realistic = could be mistaken for a real photo or footage. */
  ai?: {tool: string; realistic: boolean};
  /** Paid stock: the plan it was licensed under. */
  paid?: {service: string; plan?: string};
  /** A person looked and cleared a pause (who, when). Clears pause reasons, never blocks. */
  cleared?: {by: string; at: string; note?: string};
};

const BASE: Record<Licence, {status: Verdict['status']; credit: boolean; why: string}> = {
  'PD': {status: 'ok', credit: false, why: ''},
  'CC0': {status: 'ok', credit: false, why: ''},
  'CC-BY': {status: 'ok', credit: true, why: ''},
  'CC-BY-SA': {status: 'pause', credit: true, why: 'CC BY-SA: our treated version may count as an adaptation that must be shared alike; check before publish'},
  'CC-BY-NC': {status: 'block', credit: true, why: 'non-commercial licence: a monetised channel cannot use it'},
  'CC-BY-ND': {status: 'block', credit: true, why: 'no-derivatives licence: treatments, crops and cutouts change it'},
  'NASA': {status: 'ok', credit: true, why: ''},
  'Pexels': {status: 'ok', credit: true, why: ''},
  'Pixabay': {status: 'ok', credit: false, why: ''},
  'Unsplash': {status: 'ok', credit: true, why: ''},
  'paid': {status: 'ok', credit: false, why: ''},
  'own': {status: 'ok', credit: false, why: ''},
  'AI': {status: 'ok', credit: false, why: ''},
  // Our own screenshot of a public web page (vp media capture), shown as the page itself in a browser frame: credited
  // to the site. A page with a person or a product shot on it still sets people/logos and pauses.
  'screenshot': {status: 'ok', credit: true, why: ''},
  'rights-check': {status: 'pause', credit: true, why: 'rights vary per item (e.g. Library of Congress): read the rights statement and set the real licence'},
  'editorial': {status: 'block', credit: true, why: 'editorial-only licence: not for a commercial channel'},
  'unknown': {status: 'block', credit: false, why: 'no licence recorded: find it (vp media add --licence) or drop the file'},
};

const rank = {ok: 0, pause: 1, block: 2} as const;
const worse = (a: Verdict['status'], b: Verdict['status']) => (rank[b] > rank[a] ? b : a);

export function classify(f: Facts): Verdict {
  const b = BASE[f.licence];
  let status = b.status; const reasons = b.why ? [b.why] : [];
  const pause = (why: string) => { status = worse(status, 'pause'); reasons.push(why); };
  if (f.licence === 'paid' && !f.paid?.service) { status = 'block'; reasons.push('paid stock with no service recorded: add --service and --plan'); }
  if (f.licence === 'AI' && !f.ai) { status = 'block'; reasons.push('AI licence without the tool recorded'); }
  if (f.people) pause('recognisable people: needs a model release or a public-domain/editorially safe source');
  if (f.logos) pause('logos or trademarks: fine to show in passing, not as endorsement; check use');
  if (f.ai?.realistic) pause('realistic AI image or video: needs the YouTube altered/synthetic content disclosure; prefer non-realistic styles');
  if (f.licence === 'NASA' && f.logos) reasons.push('NASA insignia/logo use is restricted');
  // A person's clearance lifts pauses, never blocks.
  if (status === 'pause' && f.cleared) return {status: 'ok', credit: b.credit, reasons: [...reasons.map((r) => `cleared by ${f.cleared!.by}: ${r}`)]};
  return {status, credit: b.credit, reasons};
}

/** Map a licence name as providers write it (Commons "CC BY-SA 4.0", "Public domain") to ours. */
export function normaliseLicence(name: string | undefined): Licence {
  const n = (name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!n) return 'unknown';
  if (/^(pd|public domain)|^pd-|no known copyright|no restrictions/.test(n)) return 'PD';
  if (/^cc0|cc-zero|cc zero/.test(n)) return 'CC0';
  const cc = n.replace(/-/g, ' ').match(/^cc by( (sa|nc|nd))*( nc| sa| nd)*/);
  if (cc) {
    if (/\bnc\b/.test(n.replace(/-/g, ' '))) return 'CC-BY-NC';
    if (/\bnd\b/.test(n.replace(/-/g, ' '))) return 'CC-BY-ND';
    if (/\bsa\b/.test(n.replace(/-/g, ' '))) return 'CC-BY-SA';
    return 'CC-BY';
  }
  const direct = LICENCES.find((l) => l.toLowerCase() === n);
  return direct ?? 'unknown';
}
