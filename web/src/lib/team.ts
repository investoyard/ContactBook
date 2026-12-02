// Team members of the shared book (names for "edited by", and the owner's team screen).
import { useEffect, useState } from 'react';
import { api } from './api';
import { getMeta, setMeta } from './db';

export interface Member { id: string; name: string; mobile: string; role: 'owner' | 'assistant'; createdAt: string; isMe: boolean }

let cache: Member[] = [];
const listeners = new Set<(m: Member[]) => void>();
const emit = () => listeners.forEach((fn) => fn(cache));

void getMeta<Member[]>('team').then((m) => { if (m && !cache.length) { cache = m; emit(); } });

export async function refreshTeam() {
  const { members } = await api<{ members: Member[] }>('/team');
  cache = members;
  await setMeta('team', members);
  emit();
  return members;
}

export function useTeam() {
  const [m, setM] = useState(cache);
  useEffect(() => {
    listeners.add(setM);
    setM(cache);
    void refreshTeam().catch(() => {}); // offline: keep the saved list
    return () => void listeners.delete(setM);
  }, []);
  return m;
}

export const memberName = (team: Member[], id?: string | null) => (id ? team.find((t) => t.id === id)?.name : undefined);
