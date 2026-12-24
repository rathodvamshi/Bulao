const VALID_SECURE_STORE_KEY_REGEX = /^[A-Za-z0-9._-]+$/;
const SAFE_LITERAL_SEGMENT_REGEX = /^[A-Za-z0-9_-]+$/;

/** Expo SecureStore permits only letters, numbers, '.', '-', and '_'. */
export function isValidSecureStoreKey(key: string): boolean {
  return key.length > 0 && VALID_SECURE_STORE_KEY_REGEX.test(key);
}

function encodeUtf8Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i]!.toString(16).padStart(2, "0");
  }
  return out;
}

/**
 * Produces a collision-free key segment restricted to Expo SecureStore's
 * allowed character set ([A-Za-z0-9._-]). Segments containing only [A-Za-z0-9_-]
 * stay literal (no '.'); all others encode as 'h.' + UTF-8 hex so they never
 * collide with literal segments or emit invalid characters like ':'.
 */
export function toSafeSecureStoreKeySegment(raw: string): string {
  if (!raw) return "anon";
  if (SAFE_LITERAL_SEGMENT_REGEX.test(raw)) {
    return raw;
  }
  return `h.${encodeUtf8Hex(raw)}`;
}
