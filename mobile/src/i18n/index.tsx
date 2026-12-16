import { create } from "zustand";
import type { SupportedLanguage } from "@bulao/domain";
import { secureStorage } from "../store/secureStorage";
import { POST_JOB_STRINGS, type PostJobUIStrings } from "./jobStrings";

const LANG_STORAGE_KEY = "bulao_app_language_v1";

function detectDefaultLanguage(): SupportedLanguage {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale?.toLowerCase() || "";
    if (locale.startsWith("te")) return "te";
    if (locale.startsWith("hi")) return "hi";
  } catch {
    // Fallback to English safely
  }
  return "en";
}

type LanguageState = {
  language: SupportedLanguage;
  hydrated: boolean;
  setLanguage: (lang: SupportedLanguage) => void;
  hydrateLanguage: () => Promise<void>;
};

export const useLanguageStore = create<LanguageState>((set, get) => ({
  language: detectDefaultLanguage(),
  hydrated: false,
  setLanguage: (language) => {
    set({ language, hydrated: true });
    void Promise.resolve(secureStorage.setItem(LANG_STORAGE_KEY, language)).catch(() => undefined);
  },
  hydrateLanguage: async () => {
    if (get().hydrated) return;
    try {
      const saved = await secureStorage.getItem(LANG_STORAGE_KEY);
      if (saved === "en" || saved === "te" || saved === "hi") {
        set({ language: saved, hydrated: true });
        return;
      }
    } catch {
      // Safe fallback
    }
    set({ hydrated: true });
  },
}));

export function usePostJobStrings(): {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  strings: PostJobUIStrings;
} {
  const language = useLanguageStore((s) => s.language);
  const setLanguage = useLanguageStore((s) => s.setLanguage);
  return {
    language,
    setLanguage,
    strings: POST_JOB_STRINGS[language],
  };
}

export { POST_JOB_STRINGS };
