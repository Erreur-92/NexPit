import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/**
 * Sécurité de l'espace interne : mots de passe et double authentification.
 * Fonctions pures, sans base ni requête, pour pouvoir les tester telles quelles.
 */

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/* --- Mots de passe --------------------------------------------------------- */

// Paramètres OWASP pour scrypt (N=2^15, r=8, p=3). Stockés dans le condensé :
// on pourra les relever plus tard sans invalider les comptes existants.
const N = 2 ** 15;
const R = 8;
const P = 3;

function derive(pw: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(pw.normalize("NFKC"), salt, 32, { N: n, r, p, maxmem: 256 * n * r }, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );
}

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(pw, salt, N, R, P);
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [algo, n, r, p, salt, key] = stored.split("$");
  if (algo !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "base64");
  const got = await derive(pw, Buffer.from(salt, "base64"), Number(n), Number(r), Number(p));
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/** Condensé factice : un email inconnu coûte le même temps qu'un vrai compte. */
export const DUMMY_HASH = `scrypt$${N}$${R}$${P}$${"A".repeat(22)}==$${"A".repeat(43)}=`;

const WEAK = ["nexpit", "password", "motdepasse", "azerty", "qwerty", "123456"];

/** Renvoie la raison du refus, ou null si le mot de passe est acceptable. */
export function passwordProblem(pw: string, email: string): string | null {
  if (pw.length < 12) return "Le mot de passe doit faire au moins 12 caractères.";
  if (pw.length > 128) return "Le mot de passe ne peut pas dépasser 128 caractères.";
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/\d/.test(pw) || !/[^A-Za-z0-9]/.test(pw)) {
    return "Il faut au moins une minuscule, une majuscule, un chiffre et un caractère spécial.";
  }
  const lower = pw.toLowerCase();
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  if ((local.length >= 3 && lower.includes(local)) || WEAK.some((w) => lower.includes(w))) {
    return "Le mot de passe ne doit contenir ni votre adresse, ni un mot trop courant.";
  }
  return null;
}

/* --- TOTP (RFC 6238), compatible Google Authenticator --------------------- */

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of s.toUpperCase().replace(/[\s=]/g, "")) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error("Secret base32 invalide");
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** 160 bits, la taille recommandée par la RFC 4226. */
export const newTotpSecret = () => base32Encode(randomBytes(20));

export function hotp(secret: string, counter: number, digits = 6): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", base32Decode(secret)).update(msg).digest();
  const off = h[h.length - 1] & 15;
  return String((h.readUInt32BE(off) & 0x7fffffff) % 10 ** digits).padStart(digits, "0");
}

/**
 * Renvoie le pas de temps accepté, ou null. Tolère ±30 s de dérive d'horloge.
 * `lastStep` est le dernier pas déjà utilisé : un code intercepté ne peut pas
 * être rejoué, même dans sa fenêtre de validité.
 */
export function verifyTotp(secret: string, code: string, lastStep = -1, now = Date.now()): number | null {
  const clean = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(clean)) return null;
  const step = Math.floor(now / 30_000);
  for (const s of [step - 1, step, step + 1]) {
    if (s > lastStep && timingSafeEqual(Buffer.from(hotp(secret, s)), Buffer.from(clean))) return s;
  }
  return null;
}

export function otpauthUri(secret: string, email: string): string {
  const label = encodeURIComponent(`NexPit:${email}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=NexPit&algorithm=SHA1&digits=6&period=30`;
}
