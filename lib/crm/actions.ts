"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { SITE_URL } from "@/content/site";
import { fail, idle, ok, type FormState } from "@/lib/actions/types";
import { buildMail, isMailConfigured, sendMail } from "@/lib/mail";
import { checkRate, clientFingerprint, LIMITS } from "@/lib/rate-limit";
import { newId, newToken, tokenEquals } from "@/lib/tokens";
import { findBy, get, insert, insertMany, INVOICE_LOCK, list, purgeExpired, remove, removeWhere, sql, update } from "./db";
import {
  clientParty,
  contactsFromCsv,
  FORMATS,
  isModuleKind,
  MODULES,
  parseAmount,
  readField,
  sellerParty,
  today,
  VAT_RATES,
  type Contact,
  type Field,
  type Invite,
  type Invoice,
  type Line,
  type Project,
  type User,
} from "./model";
import { DUMMY_HASH, hashPassword, newTotpSecret, passwordProblem, sha256, verifyPassword, verifyTotp } from "./security";
import { closeSession, crmPath, isAdmin, openSession, requireUser } from "./session";

/**
 * Actions de l'espace interne. Toutes, sauf les trois d'accès, commencent par
 * requireUser() : une action se poste directement, sans passer par sa page.
 */

const str = (form: FormData, key: string, max = 300) => String(form.get(key) ?? "").trim().slice(0, max);

async function throttled(): Promise<boolean> {
  const fp = await clientFingerprint();
  return !checkRate(`crm:${fp}`, LIMITS.crm.limit, LIMITS.crm.windowMs).allowed;
}
const SLOW = "Trop de tentatives depuis cette connexion. Réessayez dans quelques minutes.";

/* --- Accès ----------------------------------------------------------------- */

export async function login(_: FormState, form: FormData): Promise<FormState> {
  if (await throttled()) return fail(SLOW);
  const BAD = "Email, mot de passe ou code incorrect.";
  const email = str(form, "email").toLowerCase();
  const user = await findBy<User>("user", "email", email);
  // Le hachage tourne même pour un email inconnu : le temps de réponse ne dit
  // pas si le compte existe.
  const passwordOk = await verifyPassword(String(form.get("password") ?? "").slice(0, 200), user?.passwordHash ?? DUMMY_HASH);
  if (!user) return fail(BAD);

  const verdict = await update<User, "ok" | "bad" | "locked">("user", user.id, (u) => {
    const now = Date.now();
    if (u.lockedUntil && u.lockedUntil > new Date(now).toISOString()) return "locked";
    const step = passwordOk ? verifyTotp(u.totpSecret, str(form, "code"), u.lastTotpStep ?? -1, now) : null;
    if (step === null) {
      u.failedLogins = (u.failedLogins ?? 0) + 1;
      if (u.failedLogins >= 5) {
        u.failedLogins = 0;
        u.lockedUntil = new Date(now + 15 * 60_000).toISOString();
      }
      return "bad";
    }
    u.lastTotpStep = step;
    u.failedLogins = 0;
    delete u.lockedUntil;
    return "ok";
  });
  if (verdict === "locked") return fail("Compte bloqué 15 minutes après 5 échecs consécutifs.");
  if (verdict !== "ok") return fail(BAD);

  await purgeExpired();
  await openSession(user.id);
  redirect(crmPath());
}

export async function logout(): Promise<FormState> {
  await closeSession();
  redirect(crmPath("/connexion"));
}

const INVITE_DAYS = 7;

async function createInvite(email: string, name: string, invitedBy: string): Promise<string> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 86_400_000).toISOString();
  await insert("invite", { email, name, invitedBy, expiresAt, totpSecret: newTotpSecret() }, sha256(token));
  return token;
}

function identityProblem(email: string, name: string): string | null {
  if (!FORMATS.email!.test(email)) return "Adresse email invalide.";
  return name ? null : "Le nom est obligatoire.";
}

/** Premier compte : protégé par CRM_SETUP_KEY, et seulement tant que l'espace est vide. */
export async function bootstrap(_: FormState, form: FormData): Promise<FormState> {
  if (await throttled()) return fail(SLOW);
  const key = process.env.CRM_SETUP_KEY ?? "";
  if (key.length < 16 || !tokenEquals(sha256(String(form.get("key") ?? "")), sha256(key))) {
    return fail("Clé d'installation incorrecte.");
  }
  if ((await list("user", 1)).length > 0) return fail("L'espace a déjà un compte : demandez une invitation.");
  const email = str(form, "email").toLowerCase();
  const name = str(form, "name", 80);
  const problem = identityProblem(email, name);
  if (problem) return fail(problem);
  const token = await createInvite(email, name, "installation");
  redirect(crmPath(`/inscription?jeton=${token}`));
}

export async function acceptInvite(_: FormState, form: FormData): Promise<FormState> {
  if (await throttled()) return fail(SLOW);
  const invite = await get<Invite>("invite", sha256(str(form, "token")));
  if (!invite || invite.expiresAt < new Date().toISOString()) return fail("Invitation expirée ou déjà utilisée.");

  const password = String(form.get("password") ?? "");
  if (password !== String(form.get("password2") ?? "")) return fail("Les deux mots de passe ne correspondent pas.");
  const problem = passwordProblem(password, invite.email);
  if (problem) return fail(problem);
  const step = verifyTotp(invite.totpSecret, str(form, "code"));
  if (step === null) {
    return fail("Code incorrect. Vérifiez que l'heure du téléphone est réglée automatiquement, puis tapez le code suivant.");
  }

  let userId: string;
  try {
    userId = await insert("user", {
      email: invite.email,
      name: invite.name,
      passwordHash: await hashPassword(password),
      totpSecret: invite.totpSecret,
      lastTotpStep: step,
      failedLogins: 0,
    });
  } catch (err) {
    if ((err as { code?: string }).code === "23505") return fail("Un compte existe déjà pour cette adresse.");
    throw err;
  }
  await remove("invite", invite.id);
  await openSession(userId);
  redirect(crmPath());
}

/* --- Équipe ---------------------------------------------------------------- */

export async function inviteMember(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser();
  const email = str(form, "email").toLowerCase();
  const name = str(form, "name", 80);
  const problem = identityProblem(email, name);
  if (problem) return fail(problem);
  if (await findBy("user", "email", email)) return fail("Cette personne a déjà un compte.");

  const token = await createInvite(email, name, me.name);
  const link = `${SITE_URL}${crmPath(`/inscription?jeton=${token}`)}`;
  const mail = buildMail(
    "Invitation à l'espace NexPit",
    [
      { type: "para", text: `${me.name} vous invite à rejoindre l'espace interne de NexPit.` },
      { type: "para", text: "Gardez votre téléphone à portée : la création du compte demande de scanner un QR code avec Google Authenticator." },
      { type: "action", href: link, label: "Créer mon accès" },
      { type: "note", text: `Lien personnel, valable ${INVITE_DAYS} jours et utilisable une seule fois. Ne le transférez pas.` },
    ],
    "NexPit — espace interne",
  );
  const sent = isMailConfigured()
    ? await sendMail({ to: email, subject: "Votre accès à l'espace NexPit", text: mail.text, html: mail.html })
    : { ok: false };
  refresh();
  return ok(
    // Le lien est toujours affiché : un email accepté par le SMTP peut finir en quarantaine chez le destinataire.
    `${sent.ok ? `Invitation envoyée à ${email}. Si elle n'arrive pas, transmettez` : "L'email n'a pas pu partir. Transmettez"} vous-même ce lien à ${name} (valable ${INVITE_DAYS} jours) : ${link}`,
  );
}

export async function revokeInvite(_: FormState, form: FormData): Promise<FormState> {
  if (!isAdmin(await requireUser())) return fail("Seuls les administrateurs peuvent annuler une invitation.");
  await remove("invite", str(form, "id", 100));
  refresh();
  return ok("");
}

/** Retirer l'accès coupe aussi les sessions ouvertes. Pour un téléphone perdu : retirer, puis réinviter. */
export async function removeMember(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser();
  if (!isAdmin(me)) return fail("Seuls les administrateurs peuvent retirer un accès.");
  const id = str(form, "id", 100);
  if (id === me.id) return fail("Vous ne pouvez pas retirer votre propre accès.");
  await remove("user", id);
  await removeWhere("session", "userId", id);
  refresh();
  return ok("Accès retiré.");
}

/* --- Fiches : contacts, projets, événements -------------------------------- */

export async function saveRecord(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser();
  const kind = str(form, "kind");
  if (!isModuleKind(kind)) return fail("Type de fiche inconnu.");
  const fields: readonly Field[] = MODULES[kind].fields;

  const data: Record<string, unknown> = {};
  const errors: string[] = [];
  for (const f of fields) {
    if (f.type === "users") {
      data[f.name] = form.getAll(f.name).map(String).slice(0, 50);
      continue;
    }
    const { value, error } = readField(f, String(form.get(f.name) ?? ""));
    if (error) errors.push(error);
    data[f.name] = value;
  }
  if (kind === "event" && data.start && data.end && String(data.end) <= String(data.start)) {
    errors.push("Fin : doit être après le début");
  }
  if (errors.length) return fail(`${errors.join(". ")}.`);

  const id = str(form, "id", 100);
  if (id) {
    const found = await update(kind, id, (d) => {
      Object.assign(d, data);
      return true;
    });
    if (!found) return fail("Fiche introuvable : elle a peut-être été supprimée.");
    refresh();
    return ok("Enregistré.");
  }
  const created = await insert(kind, { ...data, createdBy: me.id });
  // Un projet neuf s'ouvre directement : c'est là qu'on ajoute ses tâches.
  redirect(crmPath(kind === "project" ? `/projets/${created}` : MODULES[kind].path));
}

/** Import du modèle CSV. Une erreur bloque tout ; une entreprise déjà présente est ignorée, jamais écrasée. */
export async function importContacts(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser();
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return fail("Choisissez un fichier CSV.");
  const bytes = await file.arrayBuffer();
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes); // CSV enregistré par Excel sous Windows
  }

  const { contacts, errors } = contactsFromCsv(text);
  if (errors.length) {
    const more = errors.length > 5 ? ` (et ${errors.length - 5} autres erreurs)` : "";
    return fail(`Rien n'a été importé. ${errors.slice(0, 5).join(". ")}${more}.`);
  }

  const existing = await sql("SELECT data->>'company' AS company FROM crm_records WHERE kind = 'contact'");
  const seen = new Set(existing.rows.map((r) => String(r.company).toLowerCase()));
  const skipped: string[] = [];
  const fresh = contacts.filter((c) => {
    const key = c.company.toLowerCase();
    if (seen.has(key)) skipped.push(c.company);
    else return seen.add(key);
  });
  await insertMany("contact", fresh.map((c) => ({ ...c, createdBy: me.id })));
  refresh();
  const names = `${skipped.slice(0, 10).join(", ")}${skipped.length > 10 ? "…" : ""}`;
  return ok(`${fresh.length} fiche(s) importée(s).${skipped.length ? ` ${skipped.length} ignorée(s), entreprise déjà présente (${names}).` : ""}`);
}

export async function deleteRecord(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const kind = str(form, "kind");
  if (!isModuleKind(kind)) return fail("Type de fiche inconnu.");
  await remove(kind, str(form, "id", 100));
  redirect(crmPath(MODULES[kind].path));
}

export async function taskAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const op = str(form, "op");
  const taskId = str(form, "task", 100);
  const title = str(form, "title");
  const assignee = str(form, "assignee", 100);
  const found = await update<Project, boolean>("project", str(form, "project", 100), (p) => {
    const tasks = (p.tasks ??= []);
    if (op === "add" && title) tasks.push({ id: newId(), title, done: false, assignee });
    const task = tasks.find((t) => t.id === taskId);
    if (op === "toggle" && task) task.done = !task.done;
    if (op === "remove") p.tasks = tasks.filter((t) => t.id !== taskId);
    return true;
  });
  if (!found) return fail("Projet introuvable.");
  refresh();
  return ok("");
}

/* --- Chat ------------------------------------------------------------------ */

export async function postMessage(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser();
  const text = str(form, "text", 4000);
  if (!text) return idle;
  await insert("message", { userId: me.id, author: me.name, text });
  refresh();
  return ok("");
}

/* --- Factures -------------------------------------------------------------- */

export async function saveInvoice(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser();
  const labels = form.getAll("line_label").map((v) => String(v).trim().slice(0, 300));
  const qtys = form.getAll("line_qty").map((v) => String(v));
  const prices = form.getAll("line_price").map((v) => String(v));

  const lines: Line[] = [];
  for (let i = 0; i < labels.length && i < 100; i++) {
    if (!labels[i] && !prices[i]?.trim()) continue; // ligne laissée vide
    const qty = parseAmount(qtys[i] ?? "");
    const price = parseAmount(prices[i] ?? "");
    if (!labels[i] || !(qty > 0) || qty > 1e6 || !Number.isFinite(price) || Math.abs(price) > 1e7) {
      return fail(`Ligne ${i + 1} : désignation, quantité positive et prix unitaire sont nécessaires.`);
    }
    lines.push({ label: labels[i], qty, unitCents: Math.round(price * 100) });
  }
  const vatRate = Number(str(form, "vatRate"));
  if (!VAT_RATES.some(([v]) => Number(v) === vatRate)) return fail("Taux de TVA invalide.");
  const dueDate = str(form, "dueDate");
  if (!FORMATS.date!.test(dueDate)) return fail("Date d'échéance invalide.");

  const data = {
    contactId: str(form, "contactId", 100),
    period: str(form, "period", 200),
    notes: str(form, "notes", 5000),
    dueDate,
    vatRate,
    lines,
  };
  const id = str(form, "id", 100);
  if (id) {
    const saved = await update<Invoice, boolean>("invoice", id, (inv) => {
      if (inv.status !== "brouillon") return false;
      Object.assign(inv, data);
      return true;
    });
    if (!saved) return fail("Une facture émise ne se modifie plus.");
    refresh();
    return ok("Brouillon enregistré.");
  }
  const created = await insert("invoice", { ...data, status: "brouillon", createdBy: me.id });
  redirect(crmPath(`/factures/${created}`));
}

/**
 * Émission et suivi du paiement.
 *
 * Le numéro n'est attribué qu'à l'émission, sous verrou : la loi impose une
 * suite chronologique sans trou, et un brouillon supprimé n'en consomme pas.
 * Client et émetteur sont recopiés dans la facture à ce moment-là.
 */
export async function invoiceAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const op = str(form, "op");
  const paidAt = str(form, "paidAt");
  const problem = await update<Invoice, string | null>("invoice", str(form, "id", 100), async (inv, client) => {
    if (op === "issue") {
      if (inv.status !== "brouillon") return "Cette facture est déjà émise.";
      if (!inv.lines.length) return "Ajoutez au moins une ligne avant d'émettre.";
      const contact = await get<Contact>("contact", inv.contactId, client);
      if (!contact) return "Choisissez un client existant avant d'émettre.";
      if (!contact.address.trim()) return "La fiche du client n'a pas d'adresse : elle est obligatoire sur une facture.";

      await client.query("SELECT pg_advisory_xact_lock($1)", [INVOICE_LOCK]);
      const year = today().slice(0, 4);
      const res = await client.query<{ n: string | null }>(
        "SELECT max(data->>'number') AS n FROM crm_records WHERE kind = 'invoice' AND data->>'number' LIKE $1",
        [`F${year}-%`],
      );
      const next = res.rows[0]?.n ? Number(res.rows[0].n.slice(-4)) + 1 : 1;
      inv.number = `F${year}-${String(next).padStart(4, "0")}`;
      inv.issueDate = today();
      inv.status = "emise";
      inv.client = clientParty(contact);
      inv.seller = sellerParty();
    } else if (op === "paid" && inv.status === "emise") {
      inv.status = "payee";
      inv.paidAt = FORMATS.date!.test(paidAt) ? paidAt : today();
    } else if (op === "unpaid" && inv.status === "payee") {
      inv.status = "emise";
      delete inv.paidAt;
    }
    return null;
  });
  if (problem === undefined) return fail("Facture introuvable.");
  if (problem) return fail(problem);
  refresh();
  return ok(op === "issue" ? "Facture émise : elle est désormais numérotée et figée." : "Statut mis à jour.");
}

export async function deleteInvoice(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  // La condition est dans la requête : un brouillon émis entre-temps ne part pas.
  const res = await sql("DELETE FROM crm_records WHERE kind = 'invoice' AND id = $1 AND data->>'status' = 'brouillon'", [
    str(form, "id", 100),
  ]);
  if (!res.rowCount) return fail("Seuls les brouillons peuvent être supprimés.");
  redirect(crmPath("/factures"));
}
