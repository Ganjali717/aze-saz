import { az, type MessageKey } from '../../i18n/az';
import { useI18n } from '../../i18n/context';

// Message key for a value that comes from the API (a kind, a workflow, an
// audit action): the known key, or null so the caller shows the raw value.
export function msgKey(key: string): MessageKey | null {
  return key in az ? (key as MessageKey) : null;
}

// useLabel translates an API value through its message key, falling back to
// the raw value.
export function useLabel() {
  const { t } = useI18n();
  return (key: string, raw: string) => {
    const m = msgKey(key);
    return m ? t(m) : raw;
  };
}
