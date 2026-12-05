/**
 * PoE2 Wrapped — Encrypted Sample Loader (AES-GCM)
 * Decrypts ./sample.json when #s={key} or ?s={key} is present in the URL.
 */
(function (root) {
  "use strict";

  const ns = (root.PoE2Wrapped = root.PoE2Wrapped || {});

  function fromB64Url(str) {
    const b64 = str.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  async function decryptPayload(encObj, keyB64Url) {
    if (!root.crypto || !root.crypto.subtle) {
      throw new Error("Web Crypto API unavailable (requires HTTPS or localhost).");
    }

    const keyBytes = fromB64Url(keyB64Url);
    const iv = fromB64Url(encObj.iv);
    const ciphertext = fromB64Url(encObj.ciphertext);

    const cryptoKey = await root.crypto.subtle.importKey(
      "raw",
      keyBytes,
      { name: "AES-GCM" },
      false,
      ["decrypt"]
    );

    const plainBuf = await root.crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      cryptoKey,
      ciphertext
    );

    return JSON.parse(new TextDecoder().decode(plainBuf));
  }

  function getSampleKeyFromUrl() {
    const hashParams = new URLSearchParams(root.location.hash.replace(/^#/, ""));
    const searchParams = new URLSearchParams(root.location.search);
    const key = hashParams.get("s") || searchParams.get("s");
    return key ? key.trim() : null;
  }

  /**
   * Attempts to fetch and decrypt ./sample.json using the URL key.
   * Returns decrypted report object on success, or null if absent/invalid.
   */
  async function tryLoadEncryptedSample(onProgress) {
    const sampleKey = getSampleKeyFromUrl();
    if (!sampleKey) return null;

    try {
      if (typeof onProgress === "function") {
        onProgress("Unlocking Demo Report", "Decrypting sample.json...", 50);
      }

      const res = await fetch("./sample.json");
      if (!res.ok) return null;

      const encData = await res.json();
      if (!encData || !encData.iv || !encData.ciphertext) return null;

      return await decryptPayload(encData, sampleKey);
    } catch (_) {
      // Incorrect key, corrupted file, or insecure file:// context -> fall back to dropzone
      return null;
    }
  }

  ns.decryptSample = {
    decryptPayload,
    getSampleKeyFromUrl,
    tryLoadEncryptedSample,
  };
})(window);
