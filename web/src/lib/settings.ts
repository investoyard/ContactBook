// User preferences (WhatsApp templates, reminder time). Kept on the phone and on the server,
// so they're the same on every device and still work offline.
import { useEffect, useState } from 'react';
import { api, ApiError } from './api';
import { getMeta, setMeta } from './db';

export interface Settings {
  templates: Partial<Record<string, string>>; // see wish.ts TemplateKey
  reminders: { enabled: boolean; time: string; daysBefore: number[] };
  timezone: string;
}

export const DEFAULT_SETTINGS: Settings = {
  templates: {},
  reminders: { enabled: true, time: '08:00', daysBefore: [0, 1, 7] },
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
};

let current: Settings = DEFAULT_SETTINGS;
const listeners = new Set<(s: Settings) => void>();
const emit = () => listeners.forEach((fn) => fn(current));

const merge = (s?: Partial<Settings> | null): Settings => ({
  templates: { ...(s?.templates || {}) },
  reminders: { ...DEFAULT_SETTINGS.reminders, ...(s?.reminders || {}) },
  timezone: s?.timezone || DEFAULT_SETTINGS.timezone,
});

void getMeta<Settings>('settings').then((s) => {
  if (s) {
    current = merge(s);
    emit();
  }
});

export const getSettings = () => current;

export function useSettings() {
  const [s, setS] = useState(current);
  useEffect(() => {
    listeners.add(setS);
    setS(current);
    return () => void listeners.delete(setS);
  }, []);
  return s;
}

export async function saveSettings(next: Settings) {
  current = merge(next);
  emit();
  await setMeta('settings', current);
  await setMeta('settingsPending', true);
  await pushSettingsIfPending().catch(() => {}); // offline: sent on next sync
}

export async function pushSettingsIfPending() {
  if (!(await getMeta<boolean>('settingsPending'))) return;
  let res: { settings: Settings };
  try {
    res = await api<{ settings: Settings }>('/settings', { method: 'PUT', body: { settings: current } });
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) {
      // team member without permission: drop the local change, the owner's settings win
      await setMeta('settingsPending', false);
      return;
    }
    throw err;
  }
  current = merge(res.settings);
  await setMeta('settings', current);
  await setMeta('settingsPending', false);
  emit();
}

export async function pullSettings() {
  if (await getMeta<boolean>('settingsPending')) return;
  const res = await api<{ settings: Settings }>('/settings');
  current = merge(res.settings);
  await setMeta('settings', current);
  emit();
}
