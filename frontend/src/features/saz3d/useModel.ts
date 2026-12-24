import { useEffect, useRef, useState } from 'react';
import type { Model } from './model';
import { hasWebGL, isWeak } from './parts';

type Lazy = typeof import('./view3d');

/** A picture that can be changed for its 3D model: the model and three.js
 * load when they are asked for; where they cannot, the picture stays. */
export function useModel<K extends string>(load: (m: Lazy) => Promise<Model<K>>) {
  const [open, setOpen] = useState<{ View: Lazy['Model3D']; Studio: Lazy['SazStudio']; model: Model<K> } | null>(null);
  const [state, setState] = useState<'picture' | 'loading' | 'failed'>('picture');
  // Only the last thing asked for counts: another model may be chosen meanwhile.
  const turn = useRef(0);
  useEffect(() => () => { turn.current += 1; }, []);

  const back = (failed = false) => {
    turn.current += 1;
    setOpen(null);
    setState(failed ? 'failed' : 'picture');
  };
  const start = (how = load) => {
    if (isWeak(navigator) || !hasWebGL()) {
      back(true);
      return;
    }
    const mine = ++turn.current;
    setState('loading');
    import('./view3d')
      .then(async (m) => {
        const model = await how(m);
        if (mine !== turn.current) {
          model.dispose();
          return;
        }
        setOpen({ View: m.Model3D, Studio: m.SazStudio, model });
        setState('picture');
      })
      .catch(() => { if (mine === turn.current) back(true); });
  };
  return { open, state, start, back };
}
