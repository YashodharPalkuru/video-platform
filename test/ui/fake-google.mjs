/** Loaded into the studio of the UI test (--import): Google and YouTube answer from here. FAKE_GOOGLE is a JSON file with the channel the owner picks. */
import {readFileSync} from 'node:fs';

const real = globalThis.fetch;
const json = (body) => new Response(JSON.stringify(body), {headers: {'content-type': 'application/json'}});
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.host === 'oauth2.googleapis.com') return json({access_token: 'a', refresh_token: 'r', expires_in: 3600, scope: 'https://www.googleapis.com/auth/youtube.force-ssl'});
  if (url.host === 'www.googleapis.com' && url.pathname === '/youtube/v3/channels') {
    const {id, title, handle} = JSON.parse(readFileSync(process.env.FAKE_GOOGLE, 'utf8'));
    return json({items: [{id, snippet: {title, customUrl: handle}}]});
  }
  return real(input, init);
};
