/** Notifications on this device: signing this browser up with the studio, and telling the studio which video is on screen. */
import {api} from './api';

/** Why this browser cannot get notifications, in words, or null when it can. */
export const cannot = (): string | null => {
  if (!window.isSecureContext) return 'Notifications need the https address. Open the studio through Tailscale on this device, not through the Wi-Fi address.';
  const ios = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return ios ? 'On an iPhone or iPad, first press Share, then Add to Home Screen, and open the studio from there.' : 'This browser has no notifications. Chrome, Edge, Firefox and Safari do.';
  if (Notification.permission === 'denied') return 'This browser blocks the studio\'s notifications. Allow them in the site settings (the icon beside the address), then reload.';
  return null;
};
const deviceName = () => {
  const ua = navigator.userAgent;
  const on = /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet') : /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Computer';
  const app = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : 'Safari';
  return `${on}, ${app}`;
};
const worker = async () => (await navigator.serviceWorker?.getRegistration()) ?? null;
const subscription = async () => (await worker())?.pushManager?.getSubscription() ?? null;
const bytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const b64 = (b: ArrayBuffer | null | undefined) => (b ? btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '');

const signUp = async () => {
  const reg = await worker();
  if (!reg) throw new Error('The studio app is not ready in this browser yet: reload the page and try again.');
  const {key} = await api.notify();
  let sub = await reg.pushManager.getSubscription();
  // Made with an older key of the studio: the push service would refuse it.
  if (sub && b64(sub.options.applicationServerKey) !== key) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: bytes(key)});
  return (await api.notifyDevice(sub.toJSON(), deviceName())).id;
};
/** This browser's id at the studio when notifications are on here, else null. Signs up again when the studio forgot it. */
export const current = async (): Promise<string | null> => {
  if (cannot() || Notification.permission !== 'granted' || !(await subscription())) return null;
  return signUp();
};
/** Must be called from a click: the browser asks the person. */
export const turnOn = async (): Promise<string> => {
  const why = cannot();
  if (why) throw new Error(why);
  if (await Notification.requestPermission() !== 'granted') throw new Error(cannot() ?? 'Notifications stay off: the browser was not allowed to show them.');
  return signUp();
};
export const turnOff = async (id: string) => { await (await subscription())?.unsubscribe(); await api.notifyOff(id); };

/** Moved, typed or tapped this recently: the owner is at the page, not only leaving it open. */
const AWAY_MS = 120_000;
/** While a video is on screen and in use, the studio does not notify about it, and its old notifications go. */
export const watchVideo = (channel: string, slug: string, onRead: () => void) => {
  let last = Date.now(), first = true;
  const say = async () => {
    if (document.visibilityState !== 'visible' || !document.hasFocus() || Date.now() - last > AWAY_MS) return;
    try {
      await api.notifyHere(channel, slug);
      for (const n of (await (await worker())?.getNotifications({tag: `${channel}/${slug}`})) ?? []) n.close();
      if (first) { first = false; onRead(); }
    } catch { /* the studio is restarting: next time */ }
  };
  // Coming back to the page counts at once, without waiting for the next turn.
  const used = () => { const was = Date.now() - last; last = Date.now(); if (was > AWAY_MS) void say(); };
  const back = () => { last = Date.now(); first = true; void say(); };
  const on = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;
  on.forEach((e) => addEventListener(e, used, {passive: true}));
  addEventListener('focus', back);
  const t = setInterval(say, 15_000);
  void say();
  return () => { clearInterval(t); removeEventListener('focus', back); on.forEach((e) => removeEventListener(e, used)); };
};
