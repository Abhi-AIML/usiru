/**
 * Alerts that reach the wrist. System notifications from the service worker are mirrored to
 * paired smartwatches (Wear OS, Galaxy Watch, Apple Watch) by the phone OS. No watch app needed.
 */
import { toast } from './ui.js';

export async function ensurePermission() {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'default') {
    try {
      return await Notification.requestPermission();
    } catch {
      return 'denied';
    }
  }
  return Notification.permission;
}

const PATTERN = { bad: [220, 90, 220, 90, 220], warn: [180, 80, 180], good: [90], info: [120] };

/**
 * @param {{ title: string, body: string, tone?: 'bad'|'warn'|'good'|'info', tag?: string }} a
 */
export async function alertUser({ title, body, tone = 'info', tag }) {
  toast(title, body, tone);
  navigator.vibrate?.(PATTERN[tone] ?? PATTERN.info);
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg)
      await reg.showNotification(
        title,
        /** @type {NotificationOptions} */ ({
          body,
          tag,
          renotify: true, // re-alert on the watch even when the tag repeats (not yet in TS DOM lib)
          vibrate: PATTERN[tone],
          icon: '/icons/icon.svg',
          badge: '/icons/icon.svg',
          silent: false,
        }),
      );
    else new Notification(title, { body, tag });
  } catch {
    /* notifications blocked: the toast + vibration already informed the user */
  }
}
