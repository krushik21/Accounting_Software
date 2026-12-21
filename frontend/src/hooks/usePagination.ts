'use client';

import { useCallback, useState } from 'react';

export interface UsePaginationOptions {
  initialPage?: number;
  initialPageSize?: number;
}

export function usePagination(options?: UsePaginationOptions) {
  const [page, setPage] = useState<number>(options?.initialPage ?? 1);
  const [pageSize, setPageSize] = useState<number>(options?.initialPageSize ?? 50);

  const resetPage = useCallback(() => setPage(1), []);

  const handlePageSizeChange = useCallback((nextSize: number) => {
    setPageSize(nextSize);
    setPage(1);
  }, []);

  return {
    page,
    pageSize,
    setPage,
    setPageSize: handlePageSizeChange,
    resetPage,
  };
}
