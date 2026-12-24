import { ApiError } from '../../api/client';
import type { ItemDoc } from './api';
import { changed, draftOf, merge, pick, type Draft, type Part } from './draft';

export interface Clash {
  theirs: ItemDoc;
  /** Who saved the newer state; '' = unknown. */
  email: string;
  parts: Part[];
}

export interface DraftState {
  draft: Draft;
  dirty: boolean;
  status: 'idle' | 'saving' | 'error';
  error: { err: unknown; auto: boolean } | null;
  clash: Clash | null;
  /** Counts up when a value came from the server: the input is drawn anew. */
  epochs: Partial<Record<Part, number>>;
}

export interface SaveBody extends Partial<Draft> {
  rev?: number;
  auto?: boolean;
}

export interface Backend {
  put: (body: SaveBody) => Promise<ItemDoc>;
  load: () => Promise<ItemDoc>;
  lastEditor: () => Promise<string>;
}

export interface Options {
  /** Published items and new ones are saved by hand only. */
  auto: (doc: ItemDoc) => boolean;
  /** Parts whose input keeps its own state: the server's spelling of them is no reason to draw it anew. */
  quiet?: Part[];
  onSaved: (doc: ItemDoc) => void;
  /** The editor closed with changes that could not be saved. */
  onLeft: (left: Left) => void;
  /** A colleague's changes to other fields were taken over. */
  onTaken: (email: string, parts: Part[]) => void;
}

export interface Left {
  base: ItemDoc;
  draft: Draft;
}

export const IDLE_MS = 2_000;
export const LONGEST_MS = 10_000;
export const RETRY_MS = 15_000;

// The state of one open item: the editor's changes, the server's state they
// started from, and the saves between them. One request at a time; what is
// typed meanwhile goes with the next one.
export class DraftStore {
  private state: DraftState;
  private listeners = new Set<() => void>();
  private idle: ReturnType<typeof setTimeout> | undefined;
  private since = 0;
  private running: Promise<boolean> | null = null;
  private live = false;

  constructor(
    private base: ItemDoc,
    private readonly backend: Backend,
    private readonly opts: Options,
    parked?: Left,
  ) {
    this.state = { draft: draftOf(base), dirty: false, status: 'idle', error: null, clash: null, epochs: {} };
    if (parked) {
      const doc = base;
      this.base = parked.base;
      this.set({ draft: parked.draft, dirty: true });
      this.receive(doc);
    }
  }

  readonly get = () => this.state;
  readonly subscribe = (f: () => void) => {
    this.listeners.add(f);
    return () => { this.listeners.delete(f); };
  };

  start() {
    this.live = true;
    if (this.state.dirty) this.plan();
  }

  /** The editor closes: saves what it may, hands over what is left. */
  async stop() {
    this.live = false;
    clearTimeout(this.idle);
    if (!this.state.dirty) return;
    const mayTry = this.opts.auto(this.base) && !this.state.clash && this.state.status !== 'error';
    if (mayTry && (await this.save(true))) return;
    // Opened again meanwhile (React's double mount): nothing is left behind.
    if (!this.isOpen()) this.opts.onLeft({ base: this.base, draft: this.state.draft });
  }

  /** Forgets the changes (the item was deleted). */
  drop() {
    this.set({ dirty: false });
  }

  edit(f: (d: Draft) => Draft) {
    if (!this.state.dirty) this.since = Date.now();
    this.set({ draft: f(this.state.draft), dirty: true });
    this.plan();
  }

  /** A newer state read from the server (a stage moved, a refetch). */
  receive(doc: ItemDoc) {
    if ((doc.rev ?? 0) <= (this.base.rev ?? 0) || this.running || this.state.clash) return;
    this.rebase(doc);
  }

  /** Saves everything typed so far; false when something is left unsaved. */
  async save(auto = false): Promise<boolean> {
    clearTimeout(this.idle);
    while (this.running) await this.running;
    if (this.state.clash) return false;
    // A new item (no rev yet) is sent even untouched: the server says what is missing.
    if (!this.state.dirty && this.base.rev) return true;
    this.running = this.send(auto);
    try {
      return await this.running;
    } finally {
      this.running = null;
      if (this.isOpen() && this.get().dirty && this.get().status !== 'error') this.plan();
    }
  }

  /** Ends a clash: my values or theirs in the parts both changed. */
  async settle(whose: 'mine' | 'theirs'): Promise<boolean> {
    const c = this.state.clash;
    if (!c) return true;
    const theirs = draftOf(c.theirs);
    const m = merge(draftOf(this.base), this.state.draft, theirs);
    const draft = whose === 'mine' ? m.draft : pick(m.draft, theirs, m.clashes);
    this.base = c.theirs;
    this.set({ clash: null, draft, dirty: changed(theirs, draft).length > 0, epochs: this.bump(whose === 'mine' ? m.taken : [...m.taken, ...m.clashes]) });
    return this.save();
  }

  private isOpen() {
    return this.live;
  }

  private set(x: Partial<DraftState>) {
    this.state = { ...this.state, ...x };
    this.listeners.forEach((f) => { f(); });
  }

  private bump(parts: Part[]) {
    const epochs = { ...this.state.epochs };
    for (const p of parts) epochs[p] = (epochs[p] ?? 0) + 1;
    return epochs;
  }

  private plan(ms = Math.max(0, Math.min(IDLE_MS, this.since + LONGEST_MS - Date.now()))) {
    clearTimeout(this.idle);
    if (this.live && !this.state.clash && this.opts.auto(this.base)) this.idle = setTimeout(() => void this.save(true), ms);
  }

  // Moves my changes onto a newer state; false when both changed the same.
  private rebase(theirs: ItemDoc): Part[] | null {
    const m = merge(draftOf(this.base), this.state.draft, draftOf(theirs));
    if (m.clashes.length > 0) return null;
    this.base = theirs;
    this.set({ draft: m.draft, dirty: changed(draftOf(theirs), m.draft).length > 0, epochs: this.bump(m.taken) });
    return m.taken;
  }

  private async send(auto: boolean): Promise<boolean> {
    this.set({ status: 'saving', error: null });
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const sent = this.state.draft;
        this.since = Date.now();
        try {
          // The relations go only when they changed: a place has thousands.
          const touched = changed(draftOf(this.base), sent);
          const { relations, incoming, ...rest } = sent;
          const body = { ...rest, ...(touched.includes('relations') ? { relations } : {}), ...(touched.includes('incoming') ? { incoming } : {}) };
          const saved = await this.backend.put({ ...body, ...(this.base.rev ? { rev: this.base.rev, auto } : {}) });
          this.accept(sent, saved);
          return !this.state.dirty;
        } catch (err) {
          if (!(err instanceof ApiError) || err.code !== 'stale') throw err;
        }
        const theirs = await this.backend.load();
        const email = await this.backend.lastEditor().catch(() => '');
        const taken = this.rebase(theirs);
        if (!taken) {
          const { clashes } = merge(draftOf(this.base), this.state.draft, draftOf(theirs));
          this.set({ status: 'idle', clash: { theirs, email, parts: clashes } });
          return false;
        }
        if (taken.length > 0) this.opts.onTaken(email, taken);
        if (!this.state.dirty) {
          this.set({ status: 'idle' });
          return true;
        }
      }
      throw new ApiError(409, 'stale', 'the item keeps changing');
    } catch (err) {
      this.set({ status: 'error', error: { err, auto } });
      // No connection: tried again by itself. A refused value waits for
      // the next change.
      if (!(err instanceof ApiError) || err.status >= 500) this.plan(RETRY_MS);
      return false;
    }
  }

  // The answer is the new base. What was typed since stays; a value the
  // server wrote differently (a YouTube link) replaces the sent one.
  private accept(sent: Draft, saved: ItemDoc) {
    const answer = draftOf(saved);
    const now = this.state.draft;
    const typed = changed(sent, now);
    const rewritten = changed(sent, answer).filter((p) => !typed.includes(p) && !this.opts.quiet?.includes(p));
    this.base = saved;
    this.set({ status: 'idle', error: null, draft: pick(answer, now, typed), dirty: typed.length > 0, epochs: this.bump(rewritten) });
    this.opts.onSaved(saved);
  }
}
