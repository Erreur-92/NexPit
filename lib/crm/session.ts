import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { newToken } from "@/lib/tokens";
import { get, insert, list, remove } from "./db";
import type { Member, Session, User } from "./model";
import { sha256 } from "./security";

/**
 * Sessions de l'espace interne.
 *
 * Le cookie ne porte qu'un jeton aléatoire ; la base n'en garde que le
 * condensé, donc une fuite de la table ne donne aucune session utilisable.
 * Le cookie est limité au chemin secret : le site public ne le reçoit jamais.
 */

/** Adresse publique d'une page de l'espace (le dossier app/crm n'est jamais exposé). */
export const crmPath = (p = "") => `/${process.env.CRM_PATH}${p}`;

const COOKIE = "nexpit_crm";
const SESSION_MS = 12 * 3600_000;

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: crmPath(),
    maxAge,
  };
}

export async function openSession(userId: string): Promise<void> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_MS).toISOString();
  await insert("session", { userId, expiresAt }, sha256(token));
  (await cookies()).set(COOKIE, token, cookieOptions(SESSION_MS / 1000));
}

export async function closeSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await remove("session", sha256(token));
  jar.set(COOKIE, "", cookieOptions(0));
}

export const currentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const session = await get<Session>("session", sha256(token));
  if (!session || session.expiresAt < new Date().toISOString()) return null;
  return (await get<User>("user", session.userId)) ?? null;
});

/** À appeler en tête de chaque page ET de chaque action : une action se poste sans passer par la page. */
export async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) redirect(crmPath("/connexion"));
  return user;
}

/** L'équipe, sans condensés ni secrets : seule forme à transmettre aux pages. */
export const team = cache(async (): Promise<Member[]> =>
  (await list<User>("user")).map((u) => ({ id: u.id, name: u.name, email: u.email })).reverse(),
);

/** Comptes de CRM_ADMINS : seuls à pouvoir retirer un accès ou annuler une invitation. Vide = personne. */
export const isAdmin = (user: { email: string }) =>
  (process.env.CRM_ADMINS ?? "").toLowerCase().split(",").map((e) => e.trim()).includes(user.email.toLowerCase());
