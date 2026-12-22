import { useState } from 'react';
import { useI18n } from '../../i18n/context';

interface Stored {
  id?: string;
  start?: number;
  title?: string;
  channel?: string;
  unavailable?: boolean;
}

// Source of an audio/video item: an uploaded file or a YouTube link (EM
// 2026-12-22). The link is sent as typed; the server keeps only the video
// ID and start second, fetches title and channel, and refuses YouTube for
// anything but open (public) material.
export function YouTubeSource({ value, rights, kind, onChange }: { value: unknown; rights: string; kind: unknown; onChange: (v: unknown) => void }) {
  const { t } = useI18n();
  const stored = value && typeof value === 'object' ? (value as Stored) : null;
  const [mode, setMode] = useState<'file' | 'yt'>(value ? 'yt' : 'file');
  const [link, setLink] = useState(typeof value === 'string' ? value : stored?.id ? `https://www.youtube.com/watch?v=${stored.id}${stored.start ? `&t=${String(stored.start)}` : ''}` : '');
  if (kind !== 'audio' && kind !== 'video') return null;
  const open = rights === 'open';
  return (
    <fieldset className="cms-yt">
      <legend>{t('cms.yt.source')}</legend>
      <label className="chk">
        <input type="radio" name="yt-mode" checked={mode === 'file'} onChange={() => { setMode('file'); onChange(null); }} /> {t('cms.yt.file')}
      </label>
      <label className="chk">
        <input type="radio" name="yt-mode" checked={mode === 'yt'} disabled={!open} onChange={() => { setMode('yt'); onChange(link || null); }} /> {t('cms.yt.link')}
      </label>
      {!open && <small className="muted">{t('cms.yt.onlyOpen')}</small>}
      {mode === 'yt' && open && (
        <label>
          {t('cms.yt.url')}
          <input type="url" inputMode="url" value={link} maxLength={300} onChange={(e) => { setLink(e.target.value); onChange(e.target.value.trim() || null); }} />
        </label>
      )}
      {stored?.id && mode === 'yt' && (
        <p className="muted">
          {t('cms.yt.saved').replace('{id}', stored.id).replace('{start}', stored.start ? ` · ${String(stored.start)} s` : '')}
          {stored.title ? ` · «${stored.title}»` : ''}
          {stored.channel ? ` · ${stored.channel}` : ''}
          {stored.unavailable && <b className="pom"> · {t('cms.dash.ytBroken')}</b>}
        </p>
      )}
    </fieldset>
  );
}
