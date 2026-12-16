import { POST_JOB_STRINGS, type PostJobUIStrings } from "./jobStrings";

export const APP_LANGUAGE = "en" as const;

export function usePostJobStrings(): {
  language: "en";
  strings: PostJobUIStrings;
} {
  return {
    language: APP_LANGUAGE,
    strings: POST_JOB_STRINGS.en,
  };
}

export { POST_JOB_STRINGS };
