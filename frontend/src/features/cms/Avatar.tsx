import { initials } from './hello';

/** The picture of an editor, or two letters. */
export function Avatar({ id, email, name, picture, version = '' }: { id: string; email: string; name?: string; picture?: boolean; version?: string }) {
  return (
    <span className="cms-avatar" aria-hidden="true">
      {picture ? <img src={`/api/v1/cms/users/${encodeURIComponent(id)}/avatar${version && `?v=${version}`}`} alt="" width={40} height={40} /> : initials(email, name)}
    </span>
  );
}
