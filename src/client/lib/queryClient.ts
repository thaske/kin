import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { ApiError, isNotFound } from "../api";
import { toastError } from "./toast";

/** For forms that show their own error next to the fields instead of a toast. */
export const INLINE_ERROR = { inlineError: true };

/**
 * The server is local and long lists load in pages, so any change refetches
 * whatever is on screen rather than each mutation tracking which queries it
 * touches. The refetch is awaited: a mutation's own onSuccess runs with fresh
 * data already in place.
 */
export const queryClient: QueryClient = new QueryClient({
  defaultOptions: {
    // The server is often this machine, which answers without a network.
    mutations: { networkMode: "always" },
    queries: {
      networkMode: "always",
      refetchOnWindowFocus: false,
      // Asking again won't change a 4xx answer.
      retry: (failures, error) =>
        failures < 1 && !(error instanceof ApiError && error.status < 500),
    },
  },
  queryCache: new QueryCache({
    // Pages render first-load failures themselves (see LoadError). A 404 on a
    // refetch means the item was just deleted, which is not a failure.
    onError: (error, query) => {
      if (query.state.data !== undefined && !isNotFound(error)) {
        toastError(error.message);
      }
    },
  }),
  mutationCache: new MutationCache({
    onSuccess: () => queryClient.invalidateQueries(),
    onError: (error, _variables, _context, mutation) => {
      if (!mutation.meta?.inlineError) toastError(error.message);
    },
  }),
});

export function isSavingForm(): boolean {
  return (
    queryClient.isMutating({
      predicate: (mutation) => mutation.meta?.inlineError === true,
    }) > 0
  );
}
