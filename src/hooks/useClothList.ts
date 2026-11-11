import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppData } from './useAppData';
import {
  CLOTH_PAGE_SIZE,
  countClothsByStatus,
  EMPTY_CLOTH_COUNTS,
  filterCloths,
  type ClothListCounts,
  type ClothStatusFilter,
} from '../lib/cloth-list';
import { fetchClothStatusCounts, fetchClothsPage } from '../lib/data';
import type { Cloth } from '../types';

export function useClothList() {
  const { cloths: localCloths, staff, loading: appLoading, error: appError, refetch, mode } =
    useAppData();

  const [statusFilter, setStatusFilter] = useState<ClothStatusFilter>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(0);

  const [remoteCloths, setRemoteCloths] = useState<Cloth[]>([]);
  const [remoteTotal, setRemoteTotal] = useState(0);
  const [counts, setCounts] = useState<ClothListCounts>(EMPTY_CLOTH_COUNTS);
  const [listLoading, setListLoading] = useState(false);
  const [remoteLoaded, setRemoteLoaded] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(0);
  }, [statusFilter, debouncedSearch]);

  const loadRemotePage = useCallback(
    async (pageToLoad: number, replace: boolean) => {
      setListLoading(true);
      setListError(null);

      try {
        const [{ cloths, total }, statusCounts] = await Promise.all([
          fetchClothsPage({
            page: pageToLoad,
            pageSize: CLOTH_PAGE_SIZE,
            status: statusFilter,
            search: debouncedSearch,
          }),
          replace ? fetchClothStatusCounts() : Promise.resolve(null),
        ]);

        setRemoteCloths((prev) => (replace ? cloths : [...prev, ...cloths]));
        setRemoteTotal(total);
        if (statusCounts) setCounts(statusCounts);
        setRemoteLoaded(true);
      } catch (err) {
        setListError(err instanceof Error ? err.message : 'Failed to load cloths');
        if (replace) {
          setRemoteCloths([]);
          setRemoteTotal(0);
        }
      } finally {
        setListLoading(false);
      }
    },
    [statusFilter, debouncedSearch],
  );

  useEffect(() => {
    if (mode !== 'supabase') return;
    void loadRemotePage(0, true);
  }, [mode, loadRemotePage]);

  const localFiltered = useMemo(
    () => filterCloths(localCloths, statusFilter, debouncedSearch),
    [localCloths, statusFilter, debouncedSearch],
  );

  const localCounts = useMemo(() => countClothsByStatus(localCloths), [localCloths]);

  const localVisible = useMemo(
    () => localFiltered.slice(0, (page + 1) * CLOTH_PAGE_SIZE),
    [localFiltered, page],
  );

  const useRemote = mode === 'supabase' && remoteLoaded;
  const cloths = useRemote ? remoteCloths : localVisible;
  const total = useRemote ? remoteTotal : localFiltered.length;
  const statusCounts = useRemote ? counts : localCounts;
  const hasMore = cloths.length < total;
  const loading = appLoading;

  const loadMore = useCallback(async () => {
    if (!hasMore || listLoading) return;
    const nextPage = page + 1;
    setPage(nextPage);

    if (useRemote) {
      await loadRemotePage(nextPage, false);
    }
  }, [hasMore, listLoading, page, useRemote, loadRemotePage]);

  const refreshList = useCallback(async () => {
    setPage(0);
    await Promise.all([
      refetch(),
      mode === 'supabase' ? loadRemotePage(0, true) : Promise.resolve(),
    ]);
  }, [refetch, mode, loadRemotePage]);

  return {
    cloths,
    allCloths: localCloths,
    staff,
    mode,
    loading,
    error: appError ?? listError,
    statusFilter,
    setStatusFilter,
    search,
    debouncedSearch,
    setSearch,
    statusCounts,
    total,
    hasMore,
    listLoading,
    loadMore,
    refreshList,
  };
}
