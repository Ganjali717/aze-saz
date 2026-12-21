import { Navigate } from 'react-router-dom';
// «Media»: the media items of the content desk until the upload pipeline
// (M3.5) adds files, processing status and «where used».
export function MediaPage() {
  return <Navigate to="../material?kind=media" replace />;
}
