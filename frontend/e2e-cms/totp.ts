import { createHmac } from 'node:crypto';

/** The code an authenticator app shows for a key (RFC 6238). */
export const code = (secret: string, step = 0) => {
  const bits = Array.from(secret.replace(/\s/g, '')).map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + step));
  const sum = createHmac('sha1', key).update(msg).digest();
  return String((sum.readUInt32BE(sum.readUInt8(19) & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
};
