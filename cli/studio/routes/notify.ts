/**
 * Notifications: GET /api/notify (the key a browser signs up with, and the devices that did), and
 *   POST notify/device {subscription, name}   this browser wants them
 *   POST notify/off    {id}                   not any more
 *   POST notify/test   {id}                   send one now
 *   POST notify/here   {channel, slug}        the owner is looking at this video
 */
import {isSubscription} from '../../../src/studio/notify';
import {HttpError, readBody, send} from '../http';
import {notifier} from '../notify';
import {channelById} from '../workspace';
import type {Request, Route} from './table';

const REFUSED = {gone: 'This device is signed off: turn notifications off and on again.', later: 'The push service could not be reached from the studio computer: check its internet connection.', refused: 'The push service refused the message: turn notifications off and on again.'};

export const notifyRoutes: Route<Request>[] = [
  {path: 'notify', handle: async ({req, res, parts}) => {
    if (!parts[2] && req.method === 'GET') return send(res, 200, await notifier.view());
    if (req.method !== 'POST') return false;
    const b = await readBody(req);
    switch (parts[2]) {
      case 'device':
        if (!isSubscription(b.subscription)) throw new HttpError(400, 'this browser\'s push service is not one the studio knows');
        return send(res, 200, {id: notifier.add(b.subscription, String(b.name ?? ''))});
      case 'off': notifier.remove(String(b.id)); return send(res, 200, {ok: true});
      case 'test': {
        const r = await notifier.test(String(b.id));
        if (r !== 'sent') throw new HttpError(502, REFUSED[r]);
        return send(res, 200, {ok: true});
      }
      case 'here': notifier.look(channelById(String(b.channel)).id, String(b.slug)); return send(res, 200, {ok: true});
      default: return false;
    }
  }},
];
