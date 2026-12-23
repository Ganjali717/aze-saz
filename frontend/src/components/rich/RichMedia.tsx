import { Link } from 'react-router-dom';
import type { MediaCard } from '../../api/types';
import { paths } from '../../app/paths';
import { AudioPlayer } from '../../features/player/AudioPlayer';
import { VideoPlayer } from '../../features/player/VideoPlayer';
import { YouTubePlayer } from '../../features/player/YouTubePlayer';

/** A picture, recording or video of the media library inside a text. */
export function RichMedia({ media: m, size, caption }: { media: MediaCard; size: string; caption: string }) {
  const images = m.files?.images ?? [];
  const widest = images.reduce<(typeof images)[number] | undefined>((a, x) => (!a || x.width > a.width ? x : a), undefined);
  let body;
  if (m.youtube) body = <YouTubePlayer title={m.title} video={m.youtube} poster={m.files?.youtubePoster} audio={m.kind === 'audio'} />;
  else if (m.files?.video) body = <VideoPlayer title={m.title} video={m.files.video} />;
  else if (m.files?.audio) body = <AudioPlayer title={m.title} audio={m.files.audio} />;
  else if (widest)
    body = (
      <img
        src={widest.url}
        srcSet={images.filter((x) => x.mime === widest.mime).map((x) => `${x.url} ${String(x.width)}w`).join(', ')}
        sizes="(max-width: 860px) 100vw, 760px"
        alt={caption || m.title}
        loading="lazy"
        decoding="async"
      />
    );
  // No file for this visitor (restricted, not ready): the record itself.
  else body = <Link className="rich-link" to={paths.mediaItem(m.slug)}>{m.title}</Link>;
  const credit = [m.author, m.license].filter(Boolean).join(' · ');
  return (
    <figure className={`rich-media ${['wide', 'left', 'right'].includes(size) ? size : ''}`}>
      {body}
      {(caption || credit) && (
        <figcaption>
          {caption} {credit && <small>{credit}</small>}
        </figcaption>
      )}
    </figure>
  );
}
