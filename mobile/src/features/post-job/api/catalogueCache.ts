import {
  AUTHORITATIVE_CATALOGUE,
  JOB_CATALOGUE_VERSION,
  type AuthoritativeCatalogue,
} from "@bulao/domain";
import { api } from "../../../api/client";
import { secureStorage } from "../../../store/secureStorage";

const CACHE_KEY_VERSION = "bulao_job_catalogue_version_v1";
let memoryCatalogue: AuthoritativeCatalogue = AUTHORITATIVE_CATALOGUE;

export function getCachedJobCatalogue(): AuthoritativeCatalogue {
  return memoryCatalogue;
}

export async function refreshJobCatalogueInBackground(): Promise<AuthoritativeCatalogue> {
  try {
    const response = await api<{ version: number; catalogue: AuthoritativeCatalogue }>(
      "/jobs/catalogue",
      undefined,
      "GET",
    );
    if (response?.catalogue && typeof response.version === "number") {
      if (response.version >= JOB_CATALOGUE_VERSION) {
        memoryCatalogue = response.catalogue;
        void Promise.resolve(
          secureStorage.setItem(CACHE_KEY_VERSION, String(response.version)),
        ).catch(() => undefined);
      }
    }
  } catch {
    // Offline seamlessly falls back to bundled @bulao/domain authoritative catalogue
  }
  return memoryCatalogue;
}
