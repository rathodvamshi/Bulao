import type { QueryClient } from "@tanstack/react-query";
import { invalidateMarketplaceQueries } from "./queryConfig";

/** Refresh every screen whose data can change when job work or reviews change. */
export function invalidateJobLifecycleQueries(client: QueryClient) {
  return invalidateMarketplaceQueries(client);
}
