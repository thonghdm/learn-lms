import { useAsyncResource } from '@/hooks/useAsyncResource';
import { fetchLearnerMyCourses } from '@/lib/api';

export function useMyCourses(
  query: Parameters<typeof fetchLearnerMyCourses>[0],
  enabled: boolean,
) {
  const key = JSON.stringify(query);
  const resource = useAsyncResource(
    async (signal) => ({ key, result: await fetchLearnerMyCourses(query, signal) }),
    [key],
    { enabled, keepPreviousData: true, preserveDataOnError: true },
  );
  const previous = resource.data;
  const matches = previous?.key === key;
  const showPrevious = resource.loading && previous?.result.kind === query.kind;
  const data = matches || showPrevious ? previous?.result : null;
  return {
    data,
    counts: previous?.result.counts,
    error: matches ? resource.error : resource.error ?? resource.backgroundError,
    backgroundError: matches ? resource.backgroundError : null,
    loading: resource.loading,
    isRefreshing: resource.isRefreshing,
    reload: resource.reload,
  };
}
