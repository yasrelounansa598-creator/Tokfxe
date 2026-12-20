import { auth } from '../firebase/config';

export interface OpenMusicTrack {
  id: string;
  title: string;
  audioUrl: string;
  sourceUrl: string;
  artist: string;
  artistUrl: string | null;
  license: 'CC0' | 'PDM' | 'BY';
  licenseVersion: string | null;
  licenseUrl: string;
  attribution: string;
  duration: number | null;
  filetype: string | null;
  licenseReviewRequired: true;
}

const apiBaseUrl = (): string => {
  const value = import.meta.env.VITE_TOKFXE_API_URL?.trim();
  return value ? value.replace(/\/+$/, '') : '';
};

export async function searchOpenMusic(query: string, page = 1): Promise<OpenMusicTrack[]> {
  const base = apiBaseUrl();
  if (!base) throw new Error('خادم Tok Fxe غير مضبوط للبحث في مكتبة الموسيقى.');
  const user = auth?.currentUser;
  if (!user) throw new Error('سجّل الدخول للبحث في مكتبة الموسيقى.');
  const idToken = await user.getIdToken();
  const response = await fetch(
    `${base}/api/music/search?q=${encodeURIComponent(query)}&page=${page}`,
    { headers: { Accept: 'application/json', Authorization: `Bearer ${idToken}` } },
  );
  const payload = await response.json().catch(() => null) as
    | { tracks?: OpenMusicTrack[]; error?: string }
    | null;
  if (!response.ok) throw new Error(payload?.error || 'تعذر البحث عن الموسيقى.');
  return Array.isArray(payload?.tracks) ? payload.tracks : [];
}
