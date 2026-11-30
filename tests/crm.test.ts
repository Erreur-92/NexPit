import { describe, expect, it } from "vitest";
import { mondayOf, parseAmount, totals } from "@/lib/crm/model";
import {
  base32Decode,
  base32Encode,
  hashPassword,
  hotp,
  passwordProblem,
  verifyPassword,
  verifyTotp,
} from "@/lib/crm/security";

// Secret des vecteurs de test de la RFC 6238 (annexe B), en base32.
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("TOTP", () => {
  it("reproduit les vecteurs de la RFC 6238 (SHA-1, 8 chiffres)", () => {
    expect(RFC_SECRET).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(hotp(RFC_SECRET, Math.floor(59 / 30), 8)).toBe("94287082");
    expect(hotp(RFC_SECRET, Math.floor(1111111109 / 30), 8)).toBe("07081804");
    expect(hotp(RFC_SECRET, Math.floor(1234567890 / 30), 8)).toBe("89005924");
  });

  it("aller-retour base32", () => {
    const buf = Buffer.from([0, 1, 2, 250, 251, 252, 253, 254, 255, 7]);
    expect(base32Decode(base32Encode(buf)).equals(buf)).toBe(true);
  });

  it("accepte le code courant, tolère ±30 s et refuse au-delà", () => {
    const now = 1_800_000_000_000;
    const step = Math.floor(now / 30_000);
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step), -1, now)).toBe(step);
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step - 1), -1, now)).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step - 2), -1, now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, "abc123", -1, now)).toBeNull();
  });

  it("refuse de rejouer un code déjà utilisé", () => {
    const now = 1_800_000_000_000;
    const step = Math.floor(now / 30_000);
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step), step, now)).toBeNull();
  });
});

describe("mots de passe", () => {
  it("vérifie un condensé scrypt et rejette un mauvais mot de passe", async () => {
    const hash = await hashPassword("Correct-Horse-9");
    expect(await verifyPassword("Correct-Horse-9", hash)).toBe(true);
    expect(await verifyPassword("correct-horse-9", hash)).toBe(false);
  });

  it("impose la complexité", () => {
    expect(passwordProblem("Court-1", "a@b.fr")).not.toBeNull();
    expect(passwordProblem("sansmajuscule-12", "a@b.fr")).not.toBeNull();
    expect(passwordProblem("SansSymbole1234", "a@b.fr")).not.toBeNull();
    expect(passwordProblem("Evan.Verplaetse-2026", "evan.verplaetse@x.fr")).not.toBeNull();
    expect(passwordProblem("NexPit-Rocks-2026", "a@b.fr")).not.toBeNull();
    expect(passwordProblem("Tr0mbone#Lune-Verte", "a@b.fr")).toBeNull();
  });
});

describe("factures", () => {
  it("calcule les totaux en centimes entiers", () => {
    const t = totals(
      [
        { label: "Développement", qty: 1.5, unitCents: 45_000 },
        { label: "Hébergement", qty: 3, unitCents: 1_999 },
      ],
      20,
    );
    expect(t).toEqual({ ht: 73_497, vat: 14_699, ttc: 88_196 });
  });

  it("lit les montants à la française", () => {
    expect(parseAmount("1 234,50")).toBe(1234.5);
    expect(parseAmount("12.5 €")).toBe(12.5);
    expect(Number.isNaN(parseAmount(""))).toBe(true);
  });
});

describe("agenda", () => {
  it("trouve le lundi de la semaine", () => {
    expect(mondayOf("2026-11-27")).toBe("2026-11-23"); // vendredi
    expect(mondayOf("2026-11-29")).toBe("2026-11-23"); // dimanche
    expect(mondayOf("2026-11-23")).toBe("2026-11-23");
  });
});
