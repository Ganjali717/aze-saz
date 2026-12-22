// The server's error for a CMS list (audit A-012): without it a failed
// request looked like an empty list («no users», «the trash is empty»).
export function QueryError({ error }: { error: Error | null }) {
  if (!error) return null;
  return (
    <p className="note pom" role="alert">
      {error.message}
    </p>
  );
}
