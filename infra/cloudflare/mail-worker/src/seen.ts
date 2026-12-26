// One object per nonce: the first request takes it, a second one is a replay.
// It forgets itself once the signature would be too old anyway.

import { WINDOW_SECONDS } from "./signing";

export interface SeenState {
  storage: {
    get(key: string): Promise<unknown>;
    put(key: string, value: unknown): Promise<void>;
    setAlarm(at: number): Promise<void>;
    deleteAll(): Promise<void>;
  };
}

export class Seen {
  constructor(private readonly state: SeenState) {}

  // Reads and writes of one object do not interleave (input gates).
  async fetch(): Promise<Response> {
    if (await this.state.storage.get("taken")) return new Response(null, { status: 409 });
    await this.state.storage.put("taken", true);
    await this.state.storage.setAlarm(Date.now() + 3 * WINDOW_SECONDS * 1000);
    return new Response(null, { status: 204 });
  }

  async alarm(): Promise<void> {
    await this.state.storage.deleteAll();
  }
}
