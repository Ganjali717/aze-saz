import { useI18n } from '../../i18n/context';
import { errorText } from './errors';

// The server's error for a CMS list (audit A-012): without it a failed
// request looked like an empty list («no users», «the trash is empty»).
export function QueryError({ error }: { error: Error | null }) {
  const { t } = useI18n();
  if (!error) return null;
  return (
    <p className="note pom" role="alert">
      {errorText(error, t)}
    </p>
  );
}
