import { useQuery } from '@tanstack/react-query';
import { queries } from '../../api/queries';

export function useHome(enabled = true) {
  return useQuery({ ...queries.home(), enabled });
}
