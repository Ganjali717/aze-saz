import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys } from './api';
import { errorText } from './errors';
import { Choices, Menu, MenuInput } from './Menu';
import { useToast } from './toastContext';
import { Icon } from '../../components/ui/Icon';
import { Star, X } from '../../components/ui/icons';

interface View {
  id: string;
  name: string;
  query: string;
}

// «★ Görünüşlər»: ready filters and the editor's own saved ones.
export function ViewsMenu({ query, onOpen }: { query: string; onOpen: (query: string) => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const views = useQuery({ queryKey: cmsKeys.views, queryFn: () => cms<{ items: View[] }>('GET', '/cms/views') });
  const mine = views.data?.items ?? [];
  const ready = [
    { value: 'assignee=me', label: t('cms.list.mine') },
    { value: 'workflow=in_review', label: t('cms.views.review') },
    { value: 'source=none', label: t('cms.src.none') },
  ];
  const refresh = () => qc.invalidateQueries({ queryKey: cmsKeys.views });
  const add = async (name: string, q: string) => {
    await cms('POST', '/cms/views', { name, query: q });
    await refresh();
  };
  const save = async (name: string) => {
    try {
      await add(name, query);
      toast({ text: t('cms.views.saved').replace('{name}', name) });
    } catch (e) {
      toast({ text: errorText(e, t), error: true });
    }
  };
  const remove = async (v: View) => {
    try {
      await cms('DELETE', `/cms/views/${v.id}`);
      await refresh();
      toast({
        text: t('cms.views.removed').replace('{name}', v.name),
        undo: async () => {
          await add(v.name, v.query);
          return t('cms.views.saved').replace('{name}', v.name);
        },
      });
    } catch (e) {
      toast({ text: errorText(e, t), error: true });
    }
  };
  return (
    <Menu
      label={<><Icon of={Star} size={16} />{t('cms.views.title')}</>}
      extra={<MenuInput label={query ? t('cms.views.save') : t('cms.views.saveFirst')} disabled={!query} maxLength={60} onEnter={(name) => void save(name)} />}
    >
      <Choices options={ready} value={query} onChoose={onOpen} />
      {mine.length > 0 && <hr />}
      {mine.map((v) => (
        <div key={v.id} className="cms-menu-row" role="none">
          <Choices options={[{ value: v.query, label: v.name }]} value={query} onChoose={onOpen} />
          <button type="button" role="menuitem" tabIndex={-1} aria-label={t('cms.views.remove').replace('{name}', v.name)} onClick={() => void remove(v)}>
            <Icon of={X} />
          </button>
        </div>
      ))}
    </Menu>
  );
}
