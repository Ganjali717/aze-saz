import { createContext } from 'react';

/** True inside the editor's live preview: its pages must not change the
 * title and the meta tags of the document they are shown in. */
export const HeadOff = createContext(false);
