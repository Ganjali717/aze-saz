import type { ReactNode } from 'react';

/** Pending marks content the editors have not written yet («… hazırlanır»).
 * It is drawn as the prototype's empty state (.empty: dashed frame on
 * paper), not as a bare grey line (design audit D-005). */
export function Pending({ children }: { children: ReactNode }) {
  return (
    <div className="empty empty--pending" role="note">
      <p>{children}</p>
    </div>
  );
}
