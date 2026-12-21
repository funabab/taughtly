import { useEffect, useState } from 'react';
import type { StoredConnection } from '../../lib/api';
import { LOCAL_KEYS, type PanelMessage, SESSION_KEYS } from '../../lib/messages';

export function command(message: PanelMessage): Promise<boolean> {
  return browser.runtime.sendMessage(message);
}

/** A stored value that follows every change. `undefined` until the first read finishes. */
export function useStored<T>(area: 'session' | 'local', key: string): T | null | undefined {
  const [value, setValue] = useState<T | null>();
  useEffect(() => {
    const storage = browser.storage[area];
    let current = true;
    const onChanged = (changes: Record<string, { newValue?: unknown }>) => {
      const change = changes[key];
      if (change) setValue((change.newValue as T | undefined) ?? null);
    };
    storage.onChanged.addListener(onChanged);
    storage.get(key).then((stored) => {
      if (current) setValue((existing) => existing ?? (stored[key] as T | undefined) ?? null);
    });
    return () => {
      current = false;
      storage.onChanged.removeListener(onChanged);
    };
  }, [area, key]);
  return value;
}

export const KEYS = { ...SESSION_KEYS, ...LOCAL_KEYS };

export async function saveConnection(connection: StoredConnection | null): Promise<void> {
  if (connection) await browser.storage.local.set({ [LOCAL_KEYS.connection]: connection });
  else await browser.storage.local.remove(LOCAL_KEYS.connection);
}

/** Must be called straight from a click: Chrome shows its prompt only then. */
export function askForSite(...origins: string[]): Promise<boolean> {
  return browser.permissions.request({ origins: origins.map((origin) => `${origin}/*`) });
}

export function hostOf(origin: string): string {
  return new URL(origin).host;
}
