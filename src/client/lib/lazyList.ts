import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { Page } from "../../shared/types";
import type { PageQuery } from "../api";

const PAGE_SIZE = 50;
const LOCAL_STEP = 20;

/** What `LoadMore` needs to know to fetch or reveal the rest of a list. */
export interface MoreItems {
  /** How many items are showing. */
  count: number;
  hasMore: boolean;
  loading: boolean;
  /** The last attempt failed, so wait to be asked again. */
  failed: boolean;
  load: () => void;
}

/** A list the server hands out a page at a time; the old one stays up while a new search loads. */
export function usePagedList<T, P extends Page<T> = Page<T>>({
  queryKey,
  fetchPage,
  idOf,
}: {
  queryKey: readonly unknown[];
  fetchPage: (page: PageQuery, signal: AbortSignal) => Promise<P>;
  idOf: (item: P["items"][number]) => number;
}) {
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) =>
      fetchPage({ limit: PAGE_SIZE, offset: pageParam }, signal),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.items.length, 0);
      return last.items.length > 0 && loaded < last.total ? loaded : undefined;
    },
    placeholderData: keepPreviousData,
  });
  const pages = query.data?.pages ?? [];
  // Something added between two fetches shifts the pages, repeating an item.
  const byId = new Map<number, P["items"][number]>();
  for (const page of pages)
    for (const item of page.items) byId.set(idOf(item), item);
  const items = [...byId.values()];
  const more: MoreItems = {
    count: items.length,
    hasMore: query.hasNextPage,
    loading: query.isFetching,
    failed: query.isFetchNextPageError,
    load: () => void query.fetchNextPage(),
  };
  return {
    items,
    /** The latest page, for its totals. */
    page: pages.at(-1),
    isPending: query.isPending,
    error: query.error,
    refetch: query.refetch,
    more,
  };
}

/** Renders a list that is already here a stretch at a time. */
export function useLazyItems<T>(
  all: T[],
  /** Items to show however far down they are. */
  isPinned?: (item: T) => boolean,
): { items: T[]; more: MoreItems } {
  const [shown, setShown] = useState(LOCAL_STEP);
  return {
    items: all.filter((item, index) => index < shown || isPinned?.(item)),
    more: {
      count: shown,
      hasMore: all.length > shown,
      loading: false,
      failed: false,
      load: () => setShown((count) => count + LOCAL_STEP),
    },
  };
}
