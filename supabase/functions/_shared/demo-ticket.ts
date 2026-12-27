// A short-lived, signed permission for one demo voice session. realtime-token issues it after the
// demo limits pass, and voice-proxy checks it, so the proxy can't be used to bypass those limits.

const TICKET_TTL_MS = 60_000;

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function signingKey(secret: string): Promise<CryptoKey> {
  // The prefix keeps these signatures separate from anything else derived from this secret
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(`demo-ticket:${secret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function createDemoTicket(questionId: string, secret: string, now = Date.now()): Promise<string> {
  const payload = encoder.encode(JSON.stringify({
    questionId,
    expiresAt: now + TICKET_TTL_MS,
    id: crypto.randomUUID(),
  }));
  const signature = await crypto.subtle.sign("HMAC", await signingKey(secret), payload);
  return `${toBase64Url(payload)}.${toBase64Url(new Uint8Array(signature))}`;
}

/** Returns the ticket's contents, or null if it's forged, altered, expired or malformed. */
export async function verifyDemoTicket(
  ticket: string,
  secret: string,
  now = Date.now(),
): Promise<{ questionId: string; id: string } | null> {
  try {
    const [payloadPart, signaturePart, extra] = ticket.split(".");
    if (!payloadPart || !signaturePart || extra !== undefined) return null;

    const payload = fromBase64Url(payloadPart);
    const valid = await crypto.subtle.verify("HMAC", await signingKey(secret), fromBase64Url(signaturePart), payload);
    if (!valid) return null;

    const { questionId, expiresAt, id } = JSON.parse(new TextDecoder().decode(payload));
    if (typeof questionId !== "string" || typeof id !== "string" || typeof expiresAt !== "number") return null;
    if (now > expiresAt) return null;
    return { questionId, id };
  } catch {
    return null;
  }
}
