/**
 * Encryption for people's names (project plan, "People and names").
 *
 * - `encrypt` / `decrypt`: AES-256-GCM with WebCrypto, a fresh 12-byte IV per
 *   name, stored as "v1.<iv>.<ciphertext>" (base64url). Key: NAME_ENC_KEY.
 * - `key`: HMAC-SHA256 of the normalised English spelling, so the same person
 *   matches across reports without the database revealing the name. Key:
 *   NAME_HMAC_KEY, a separate secret.
 *
 * Both secrets are 32 random bytes, base64-encoded. Without them, `npm run
 * dev` uses fixed stand-in keys (local data only) and production stores no
 * names at all. This module never logs a name, and its errors never include one.
 */

const FORMAT = "v1";
const AAD = new TextEncoder().encode("kerala-log/name/v1");
export const MAX_NAME_LENGTH = 200;

export interface NameCipher {
  encrypt(name: string): Promise<string>;
  /** Throws NameCipherError when the value can't be read with this key. */
  decrypt(stored: string): Promise<string>;
  /** The HMAC name key (64 hex characters) for an English spelling. */
  key(englishName: string): Promise<string>;
  /** True for the local stand-in keys used in `npm run dev`. */
  standIn: boolean;
}

/** A key is missing or malformed, or a stored name can't be read. Never carries a name. */
export class NameCipherError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NameCipherError";
  }
}

/* --------------------------------------------------------------- encoding */

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const standard = value.trim().replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(standard + "=".repeat((4 - (standard.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function keyBytes(secret: string, name: string): Uint8Array<ArrayBuffer> {
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = fromBase64(secret);
  } catch {
    throw new NameCipherError(`${name} isn't valid base64.`);
  }
  if (bytes.length !== 32) throw new NameCipherError(`${name} must be 32 random bytes, base64-encoded (it has ${bytes.length}).`);
  return bytes;
}

/* ------------------------------------------------------------ name keys */

/** Titles dropped before matching. */
const TITLES = new Set(["dr", "mr", "mrs", "ms", "miss", "smt", "sri", "shri", "sree", "adv", "prof", "fr", "sr", "rev", "late"]);

/**
 * Common variants in romanised Malayalam names, folded so "Rajeev" and
 * "Rajiv", "Aneesh" and "Anish", "Mathew" and "Matthew" match.
 */
function foldSpelling(token: string): string {
  return token
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/th/g, "t")
    .replace(/dh/g, "d")
    .replace(/zh/g, "l")
    .replace(/ph/g, "f")
    .replace(/w/g, "v")
    .replace(/(.)\1+/g, "$1");
}

/**
 * The text a name key is made from: lowercase Latin letters, titles dropped,
 * spellings folded, full names first and initials after, in their order
 * ("K. R. Rajeev", "Rajeev K R" and "KR Rajiv" all give "rajiv k r").
 * A name with no Latin letters (Malayalam script only) is kept as written,
 * with spaces normalised.
 */
export function normaliseNameForKey(name: string): string {
  const latin = name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  const tokens = latin
    .replace(/[^a-z]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  while (tokens.length > 1 && TITLES.has(tokens[0])) tokens.shift();

  const names: string[] = [];
  const initials: string[] = [];
  for (const token of tokens) {
    if (token.length === 1) initials.push(token);
    else if (token.length <= 3 && !/[aeiou]/.test(token)) initials.push(...token); // "KR" is two initials
    else names.push(foldSpelling(token));
  }
  if (names.length + initials.length > 0) return [...names, ...initials].join(" ");
  return `script:${name.normalize("NFC").replace(/\s+/g, " ").trim()}`;
}

/* ----------------------------------------------------------------- cipher */

const cache = new Map<string, Promise<NameCipher>>();

/** A cipher from the two base64 secrets. They must differ. */
export function createNameCipher(encryptionKey: string, hmacKey: string, standIn = false): Promise<NameCipher> {
  const cacheKey = `${standIn}|${encryptionKey}|${hmacKey}`;
  let cipher = cache.get(cacheKey);
  if (!cipher) {
    cipher = buildCipher(encryptionKey, hmacKey, standIn);
    cache.set(cacheKey, cipher);
    cipher.catch(() => cache.delete(cacheKey));
  }
  return cipher;
}

async function buildCipher(encryptionKey: string, hmacKey: string, standIn: boolean): Promise<NameCipher> {
  const encBytes = keyBytes(encryptionKey, "NAME_ENC_KEY");
  const macBytes = keyBytes(hmacKey, "NAME_HMAC_KEY");
  if (encBytes.every((byte, index) => byte === macBytes[index])) {
    throw new NameCipherError("NAME_ENC_KEY and NAME_HMAC_KEY must be different keys.");
  }
  const aes = await crypto.subtle.importKey("raw", encBytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  const mac = await crypto.subtle.importKey("raw", macBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);

  return {
    standIn,
    async encrypt(name) {
      const clean = name.normalize("NFC").trim();
      if (!clean) throw new NameCipherError("An empty name can't be stored.");
      if (clean.length > MAX_NAME_LENGTH) throw new NameCipherError(`A name can be at most ${MAX_NAME_LENGTH} characters.`);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: AAD }, aes, new TextEncoder().encode(clean));
      return `${FORMAT}.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(sealed))}`;
    },
    async decrypt(stored) {
      const [format, iv, sealed] = stored.split(".");
      if (format !== FORMAT || !iv || !sealed) throw new NameCipherError("A stored name is in an unknown format.");
      try {
        const opened = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(iv), additionalData: AAD }, aes, fromBase64(sealed));
        return new TextDecoder().decode(opened);
      } catch {
        throw new NameCipherError("A stored name can't be read with the current NAME_ENC_KEY.");
      }
    },
    async key(englishName) {
      const text = normaliseNameForKey(englishName);
      if (text === "script:") throw new NameCipherError("An empty name has no key.");
      const signature = await crypto.subtle.sign("HMAC", mac, new TextEncoder().encode(text));
      return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    },
  };
}

/** Fixed, public stand-in keys for local development only. */
async function standInKey(label: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`kerala-log local stand-in ${label} (not secret)`));
  return toBase64Url(new Uint8Array(digest));
}

/**
 * The cipher from the Worker's secrets. Without them: stand-in keys in
 * `npm run dev`, nothing in production (names are then not stored).
 */
export async function nameCipherFromEnv(env: Env, isDev: boolean): Promise<NameCipher | null> {
  const secrets = env as unknown as Partial<Record<"NAME_ENC_KEY" | "NAME_HMAC_KEY", string>>;
  const encryptionKey = secrets.NAME_ENC_KEY?.trim();
  const hmacKey = secrets.NAME_HMAC_KEY?.trim();
  if (encryptionKey && hmacKey) return createNameCipher(encryptionKey, hmacKey);
  if (!isDev) return null;
  return createNameCipher(await standInKey("name encryption"), await standInKey("name hmac"), true);
}

/** The message shown where names can't be stored because the secrets are missing. */
export const NAMES_OFF_MESSAGE =
  "Names aren't stored: the NAME_ENC_KEY and NAME_HMAC_KEY secrets aren't set. People are kept by role, age and place only.";
