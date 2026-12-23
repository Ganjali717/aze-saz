import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useI18n } from '../../i18n/context';
import { sizeText } from '../../components/ui/fileDropRules';
import { cms, cmsKeys } from './api';
import { partRange, type Upload } from './partsUpload';

/** Large uploads that stopped half-way (a reload, a lost connection): the
 * browser cannot open the file by itself, so the editor chooses it again. */
export function UnfinishedUploads({ mediaId, busy }: { mediaId?: string; busy: boolean }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: cmsKeys.uploads,
    queryFn: () => cms<{ items?: Upload[] }>('GET', '/cms/uploads'),
    retry: false, // 503: uploads in parts are not set up
    staleTime: 0,
  });
  const list = (q.data?.items ?? []).filter((u) => u.mediaId === mediaId);
  // While something is being sent, the list would show that very file.
  if (busy || list.length === 0) return null;
  const percent = (u: Upload) => Math.floor((u.done.reduce((a, n) => a + partRange(u, n)[1] - partRange(u, n)[0], 0) / u.size) * 100);
  return (
    <section className="cms-unfinished" aria-labelledby="cms-unfinished">
      <h3 id="cms-unfinished">{t('cms.upload.unfinished')}</h3>
      <p>{t('cms.upload.resume')}</p>
      <ul>
        {list.map((u) => (
          <li key={u.id}>
            <b>{u.name}</b> <span>{sizeText(u.size)} · {t('cms.upload.percent').replace('{n}', String(percent(u)))}</span>
            <button
              type="button"
              className="cms-btn"
              aria-label={t('cms.upload.drop').replace('{name}', u.name)}
              onClick={() => { void cms('DELETE', `/cms/uploads/${u.id}`).catch(() => undefined).then(() => qc.invalidateQueries({ queryKey: cmsKeys.uploads })); }}
            >
              {t('cms.cancel')}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
