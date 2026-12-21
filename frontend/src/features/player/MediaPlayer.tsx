import type { MediaCard } from '../../api/types';
import { PlayerStub } from '../../components/ui/PlayerStub';
import { AudioPlayer } from './AudioPlayer';

// The header player of a record: the audio of the first playable recording,
// or the prototype stub when there is none (restricted, not yet processed).
export function HeaderPlayer({ title, subtitle, durationSec, recordings }: { title: string; subtitle?: string; durationSec: number | null; recordings?: MediaCard[] }) {
  const audio = recordings?.find((m) => m.files?.audio)?.files?.audio;
  if (audio) return <AudioPlayer title={title} subtitle={subtitle} audio={audio} />;
  return <PlayerStub title={title} subtitle={subtitle} durationSec={durationSec} />;
}
