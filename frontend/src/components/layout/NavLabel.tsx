import type { NavLink } from '../../features/nav/navModel';
import { useI18n } from '../../i18n/context';

export function NavLabel({ label }: { label: NavLink['label'] }) {
  const { t } = useI18n();
  return <>{'key' in label ? t(label.key) : label.text}</>;
}
