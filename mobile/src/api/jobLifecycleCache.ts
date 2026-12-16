import type { QueryClient } from "@tanstack/react-query";
import { invalidateJobQueries } from "./queryConfig";

/** Refresh job-domain queries whose data can change when job work or applications change. */
export function invalidateJobLifecycleQueries(client: QueryClient) {
  return invalidateJobQueries(client);
}
