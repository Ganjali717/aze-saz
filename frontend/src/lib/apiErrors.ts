import { ApiError } from '../api/client';

export function isNotFound(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404;
}
