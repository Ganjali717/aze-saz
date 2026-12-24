import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { FileDrop, type FileEntry } from '../../components/ui/FileDrop';
import { useI18n } from '../../i18n/context';
import { cmsKeys } from './api';
import { errorText } from './errors';
import { ItemPicker } from './ItemPicker';
import { thumbURL } from './thumb';
import { useTitles } from './useTitles';
import { sendMedia } from './partsUpload';

export interface ItemImage {
  mediaId: string;
  alt: string;
  caption: string;
  focus?: { x: number; y: number };
  crop?: { x: number; y: number; w: number; h: number };
}

const IMAGES = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const round = (n: number) => Math.round(n * 10) / 10;

/** The main picture of an item: from the library or a new file, with alt
 * text, caption, crop and the point that must stay in view. */
export function ImageField({ label, value, onChange }: { label: string; value: unknown; onChange: (v: ItemImage | null) => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const v = value !== null && typeof value === 'object' ? (value as ItemImage) : null;
  const title = useTitles(v ? [`media:${v.mediaId}`] : []);
  const [choosing, setChoosing] = useState(false);
  const [sent, setSent] = useState<FileEntry | null>(null);
  const [missing, setMissing] = useState('');
  const abort = useRef<AbortController | null>(null);

  const take = (id: string, name: string) => {
    onChange({ mediaId: id, alt: name, caption: v?.caption ?? '' });
    setChoosing(false);
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    const entry: FileEntry = { id: file.name, name: file.name, size: file.size, type: file.type, status: 'uploading', progress: 0 };
    setSent(entry);
    abort.current = new AbortController();
    try {
      const doc = await sendMedia(file, undefined, (progress) => { setSent({ ...entry, progress }); }, abort.current.signal);
      setSent(null);
      take(doc.id, '');
      void qc.invalidateQueries({ queryKey: ['cms', 'items'] });
    } catch (e) {
      setSent(e instanceof DOMException ? null : { ...entry, status: 'error', error: errorText(e, t) });
    } finally {
      void qc.invalidateQueries({ queryKey: cmsKeys.uploads });
    }
  };
  const name = v ? (title('media', v.mediaId) ?? v.mediaId) : '';
  return (
    <fieldset className="cms-image">
      <legend>{label}</legend>
      {v && (
        <>
          <div className="cms-image-row">
            {missing === v.mediaId ? (
              <p className="note">{t('cms.image.noView')}</p>
            ) : (
              <Frame key={v.mediaId} value={v} onChange={onChange} onMissing={() => { setMissing(v.mediaId); }} />
            )}
            <div className="cms-image-texts">
              <p>
                <Link to={`${paths.cms()}/material/media/${encodeURIComponent(v.mediaId)}`}>{name}</Link>
              </p>
              <label>
                {t('cms.image.alt')}
                <input value={v.alt} maxLength={300} onChange={(e) => { onChange({ ...v, alt: e.target.value }); }} />
              </label>
              <label>
                {t('cms.f.caption')}
                <input value={v.caption} maxLength={500} onChange={(e) => { onChange({ ...v, caption: e.target.value }); }} />
              </label>
            </div>
          </div>
        </>
      )}
      <div className="cms-image-acts">
        <button type="button" className="cms-btn" aria-expanded={choosing} onClick={() => { setChoosing(!choosing); }}>
          {t(v ? 'cms.image.replace' : 'cms.image.choose')}
        </button>
        {v && (
          <button type="button" className="cms-btn" onClick={() => { onChange(null); }}>
            {t('cms.image.remove')}
          </button>
        )}
      </div>
      {(choosing || !v) && (
        <FileDrop
          accept={IMAGES}
          types="JPG, PNG, WebP"
          maxSize={40 * 2 ** 20}
          disabled={sent?.status === 'uploading'}
          files={sent ? [sent] : []}
          onFiles={(f) => void upload(f[0])}
          onRemove={() => { abort.current?.abort('cancel'); setSent(null); }}
        />
      )}
      {choosing && <ItemPicker kind="media" label={`${label}: ${t('cms.pick.find')}`} only={(x) => x.detail.mediaKind === 'image'} onPick={(x) => { take(x.id, x.title); }} />}
    </fieldset>
  );
}

// The picture with the crop drawn over it. A drag marks the part to keep, a
// click sets the focal point; the numbers under it do the same by keyboard.
function Frame({ value: v, onChange, onMissing }: { value: ItemImage; onChange: (v: ItemImage) => void; onMissing: () => void }) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<ItemImage['crop'] | null>(null);
  const at = (e: React.PointerEvent) => {
    const r = box.current?.getBoundingClientRect();
    return r ? { x: clamp(((e.clientX - r.left) / r.width) * 100, 0, 100), y: clamp(((e.clientY - r.top) / r.height) * 100, 0, 100) } : { x: 0, y: 0 };
  };
  const crop = drag ?? v.crop;
  const set = (part: 'crop' | 'focus', k: string, n: number) => {
    if (part === 'focus') onChange({ ...v, focus: { ...(v.focus ?? { x: 50, y: 50 }), [k]: clamp(n, 0, 100) } });
    else {
      const c = { ...(v.crop ?? { x: 0, y: 0, w: 100, h: 100 }), [k]: n };
      c.w = clamp(c.w, 5, 100);
      c.h = clamp(c.h, 5, 100);
      c.x = clamp(c.x, 0, 100 - c.w);
      c.y = clamp(c.y, 0, 100 - c.h);
      onChange({ ...v, crop: c });
    }
  };
  const num = (part: 'crop' | 'focus', k: 'x' | 'y' | 'w' | 'h', value: number) => (
    <label key={`${part}${k}`}>
      {t(`cms.image.${part}.${k}` as 'cms.image.crop.x')}
      <input type="number" min={0} max={100} value={Math.round(value)} onChange={(e) => { set(part, k, Number(e.target.value)); }} />
    </label>
  );
  return (
    <div className="cms-frame">
      <div
        ref={box}
        className="cms-frame-box"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          from.current = at(e);
        }}
        onPointerMove={(e) => {
          const a = from.current;
          if (!a) return;
          const b = at(e);
          setDrag({ x: round(Math.min(a.x, b.x)), y: round(Math.min(a.y, b.y)), w: round(Math.abs(a.x - b.x)), h: round(Math.abs(a.y - b.y)) });
        }}
        onPointerUp={(e) => {
          const p = at(e);
          from.current = null;
          setDrag(null);
          if (drag && drag.w >= 5 && drag.h >= 5) onChange({ ...v, crop: drag, focus: { x: round(drag.x + drag.w / 2), y: round(drag.y + drag.h / 2) } });
          else onChange({ ...v, focus: { x: round(p.x), y: round(p.y) } });
        }}
        onPointerCancel={() => { from.current = null; setDrag(null); }}
      >
        <img src={thumbURL(v.mediaId, 960)} alt={v.alt} draggable={false} onError={onMissing} />
        {crop && <span className="crop" style={{ left: `${String(crop.x)}%`, top: `${String(crop.y)}%`, width: `${String(crop.w)}%`, height: `${String(crop.h)}%` }} />}
        {v.focus && <span className="focus" style={{ left: `${String(v.focus.x)}%`, top: `${String(v.focus.y)}%` }} />}
      </div>
      <p className="muted">{t('cms.image.hint')}</p>
      <details>
        <summary>{t('cms.image.exact')}</summary>
        <div className="cms-frame-nums">
          {(['x', 'y', 'w', 'h'] as const).map((k) => num('crop', k, (v.crop ?? { x: 0, y: 0, w: 100, h: 100 })[k]))}
          {(['x', 'y'] as const).map((k) => num('focus', k, (v.focus ?? { x: 50, y: 50 })[k]))}
        </div>
      </details>
      {(v.crop ?? v.focus) && (
        <button type="button" className="cms-btn" onClick={() => { onChange({ mediaId: v.mediaId, alt: v.alt, caption: v.caption }); }}>
          {t('cms.image.whole')}
        </button>
      )}
    </div>
  );
}
