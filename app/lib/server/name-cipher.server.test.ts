import { describe, expect, it } from "vitest";

import { createNameCipher, NameCipherError, nameCipherFromEnv, normaliseNameForKey } from "./name-cipher.server";
import { testCipher, testKey } from "./test-helpers";

describe("normaliseNameForKey", () => {
  it("folds common spellings of the same name", () => {
    expect(normaliseNameForKey("rajeev k")).toBe(normaliseNameForKey("rajiv k"));
    expect(normaliseNameForKey("Aneesh")).toBe(normaliseNameForKey("Anish"));
    expect(normaliseNameForKey("Mathew")).toBe(normaliseNameForKey("Matthew"));
    expect(normaliseNameForKey("Unnikrishnan")).toBe(normaliseNameForKey("Unnikrishnan"));
    expect(normaliseNameForKey("Azhikode")).toBe(normaliseNameForKey("Alikode"));
  });

  it("puts initials after the name, whichever side they were printed on", () => {
    expect(normaliseNameForKey("K. R. Rajeev")).toBe("rajiv k r");
    expect(normaliseNameForKey("Rajeev K R")).toBe("rajiv k r");
    expect(normaliseNameForKey("KR Rajiv")).toBe("rajiv k r");
    expect(normaliseNameForKey("  Rajan   K. ")).toBe("rajan k");
  });

  it("drops titles and accents", () => {
    expect(normaliseNameForKey("Dr. Smt. Leela Menon")).toBe(normaliseNameForKey("Leela Menon"));
    expect(normaliseNameForKey("José")).toBe("jose");
  });

  it("keeps a Malayalam-only name as written", () => {
    expect(normaliseNameForKey("രാജൻ  കെ")).toBe("script:രാജൻ കെ");
  });

  it("keeps different people apart", () => {
    expect(normaliseNameForKey("Rajan K")).not.toBe(normaliseNameForKey("Rajesh K"));
    expect(normaliseNameForKey("Rajan K")).not.toBe(normaliseNameForKey("Rajan P"));
  });
});

describe("name cipher", () => {
  it("round-trips a name, in any script, with a fresh IV each time", async () => {
    const cipher = await testCipher();
    for (const name of ["Rajan K.", "രാജൻ കെ", "Leela Menon"]) {
      const first = await cipher.encrypt(name);
      const second = await cipher.encrypt(name);
      expect(first).toMatch(/^v1\.[\w-]+\.[\w-]+$/);
      expect(first).not.toBe(second);
      expect(first).not.toContain(name);
      expect(await cipher.decrypt(first)).toBe(name);
    }
  });

  it("refuses a tampered value or another key, without saying the name", async () => {
    const cipher = await testCipher();
    const sealed = await cipher.encrypt("Rajan K.");
    const [format, iv, body] = sealed.split(".");
    const flipped = `${format}.${iv}.${body.slice(0, -2)}${body.endsWith("A") ? "B" : "A"}${body.slice(-1)}`;
    await expect(cipher.decrypt(flipped)).rejects.toBeInstanceOf(NameCipherError);

    const other = await createNameCipher(testKey(3), testKey(4));
    const error = await other.decrypt(sealed).catch((failure: Error) => failure);
    expect(error).toBeInstanceOf(NameCipherError);
    expect(String(error)).not.toContain("Rajan");
  });

  it("gives one keyed hash per person, and a different one under another key", async () => {
    const cipher = await testCipher();
    const key = await cipher.key("rajeev k");
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(await cipher.key("Rajiv K.")).toBe(key);
    expect(await cipher.key("K Rajeev")).toBe(key);
    expect(await cipher.key("Rajesh K")).not.toBe(key);
    expect(await (await createNameCipher(testKey(1), testKey(5))).key("rajeev k")).not.toBe(key);
  });

  it("checks its keys", async () => {
    await expect(createNameCipher("c2hvcnQ=", testKey(2))).rejects.toThrow(/32 random bytes/);
    await expect(createNameCipher(testKey(1), testKey(1))).rejects.toThrow(/different/);
  });

  it("uses stand-in keys only in development", async () => {
    const empty = {} as Env;
    expect(await nameCipherFromEnv(empty, false)).toBeNull();
    const dev = await nameCipherFromEnv(empty, true);
    expect(dev?.standIn).toBe(true);
    const live = await nameCipherFromEnv({ NAME_ENC_KEY: testKey(1), NAME_HMAC_KEY: testKey(2) } as unknown as Env, false);
    expect(live?.standIn).toBe(false);
  });
});
