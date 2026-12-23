/** Address of a picture of the library for the CMS, in any workflow state. */
export const thumbURL = (mediaId: string, width: number): string => `/api/v1/cms/media/${encodeURIComponent(mediaId)}/thumb?w=${String(width)}`;
