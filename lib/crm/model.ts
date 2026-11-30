import { legalIdentity, site } from "@/content/site";
import { resolve } from "@/content/types";
import { addDaysIso, pad, toWallClock } from "@/lib/time";
import type { Row } from "./db";

/**
 * Modèle de l'espace interne : fiches, champs de formulaire, dates et montants.
 * Pur, sans base : les pages et les actions s'y réfèrent, les tests aussi.
 */

/* --- Fiches ---------------------------------------------------------------- */

export type User = Row & {
  email: string;
  name: string;
  passwordHash: string;
  totpSecret: string;
  lastTotpStep?: number;
  failedLogins?: number;
  lockedUntil?: string;
};
export type Invite = Row & { email: string; name: string; totpSecret: string; expiresAt: string; invitedBy: string };
export type Session = Row & { userId: string; expiresAt: string };
export type Member = { id: string; name: string; email: string };

export type Contact = Row & Record<"company" | "category" | "person" | "role" | "email" | "phone" | "website" | "siret" | "vat" | "address" | "notes", string>;
export type Task = { id: string; title: string; done: boolean; assignee: string };
export type Project = Row &
  Record<"name" | "contactId" | "status" | "start" | "deadline" | "description", string> & {
    members: string[];
    tasks?: Task[];
  };
export type CalEvent = Row &
  Record<"title" | "type" | "start" | "end" | "contactId" | "location" | "notes", string> & { attendees: string[] };
export type Message = Row & { userId: string; author: string; text: string };

export type Line = { label: string; qty: number; unitCents: number };
export type Party = { name: string; address: string[]; siret: string; vat: string; extra: string[] };
export type Invoice = Row & {
  status: "brouillon" | "emise" | "payee";
  number?: string;
  issueDate?: string;
  paidAt?: string;
  contactId: string;
  period: string;
  dueDate: string;
  vatRate: number;
  lines: Line[];
  notes: string;
  /** Figés à l'émission : une facture émise ne bouge plus si la fiche change. */
  client?: Party;
  seller?: Party;
};

/** Avancement d'un projet : part des tâches cochées. */
export function progressOf(p: Project): number {
  const tasks = p.tasks ?? [];
  return tasks.length ? Math.round((tasks.filter((t) => t.done).length / tasks.length) * 100) : 0;
}

/* --- Formulaires génériques ------------------------------------------------ */

export type Field = {
  name: string;
  label: string;
  type?: "text" | "email" | "tel" | "url" | "textarea" | "date" | "datetime-local" | "select" | "contact" | "users";
  required?: boolean;
  options?: readonly (readonly [string, string])[];
};

export const CONTACT_CATEGORIES = [
  ["client", "Client"],
  ["prospect", "Prospect"],
  ["partenaire", "Partenaire"],
  ["fournisseur", "Fournisseur"],
] as const;

export const PROJECT_STATUSES = [
  ["en_cours", "En cours"],
  ["a_venir", "À venir"],
  ["en_pause", "En pause"],
  ["termine", "Terminé"],
] as const;

export const EVENT_TYPES = [
  ["reunion", "Réunion interne"],
  ["client", "Rendez-vous client"],
  ["mission", "Mission / travail"],
  ["absence", "Absence / congé"],
  ["autre", "Autre"],
] as const;

export const MODULES = {
  contact: {
    path: "/contacts",
    fields: [
      { name: "company", label: "Entreprise / organisation", required: true },
      { name: "category", label: "Catégorie", type: "select", required: true, options: CONTACT_CATEGORIES },
      { name: "person", label: "Interlocuteur" },
      { name: "role", label: "Fonction" },
      { name: "email", label: "Email", type: "email" },
      { name: "phone", label: "Téléphone", type: "tel" },
      { name: "website", label: "Site web (https://…)", type: "url" },
      { name: "siret", label: "SIREN / SIRET" },
      { name: "vat", label: "N° TVA intracommunautaire" },
      { name: "address", label: "Adresse de facturation", type: "textarea" },
      { name: "notes", label: "Notes", type: "textarea" },
    ],
  },
  project: {
    path: "/projets",
    fields: [
      { name: "name", label: "Nom du projet", required: true },
      { name: "contactId", label: "Client", type: "contact" },
      { name: "status", label: "Statut", type: "select", required: true, options: PROJECT_STATUSES },
      { name: "start", label: "Début", type: "date" },
      { name: "deadline", label: "Échéance", type: "date" },
      { name: "members", label: "Équipe", type: "users" },
      { name: "description", label: "Description", type: "textarea" },
    ],
  },
  event: {
    path: "/agenda",
    fields: [
      { name: "title", label: "Titre", required: true },
      { name: "type", label: "Type", type: "select", required: true, options: EVENT_TYPES },
      { name: "start", label: "Début", type: "datetime-local", required: true },
      { name: "end", label: "Fin", type: "datetime-local", required: true },
      { name: "attendees", label: "Participants (aucun = toute l'équipe)", type: "users" },
      { name: "contactId", label: "Contact lié", type: "contact" },
      { name: "location", label: "Lieu / lien de visio" },
      { name: "notes", label: "Notes", type: "textarea" },
    ],
  },
} satisfies Record<string, { path: string; fields: readonly Field[] }>;

export type ModuleKind = keyof typeof MODULES;
export const isModuleKind = (k: string): k is ModuleKind => Object.hasOwn(MODULES, k);

export const FORMATS: Partial<Record<NonNullable<Field["type"]>, RegExp>> = {
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  url: /^https?:\/\/\S+$/,
  date: /^\d{4}-\d{2}-\d{2}$/,
  "datetime-local": /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/,
};

/** Libellé d'une valeur de liste, ou la valeur brute si elle est inconnue. */
export function labelOf(options: readonly (readonly [string, string])[], value: string): string {
  return options.find(([k]) => k === value)?.[1] ?? value;
}

/* --- Dates ----------------------------------------------------------------- */

// L'équipe est en France : les heures saisies sont des heures murales de Paris,
// stockées telles quelles (AAAA-MM-JJTHH:MM), ce qui les rend triables en texte.
export const PARIS = "Europe/Paris";

export function parisNow(d = new Date()): string {
  const w = toWallClock(d, PARIS);
  return `${w.year}-${pad(w.month)}-${pad(w.day)}T${pad(w.hour)}:${pad(w.minute)}`;
}

export const today = () => parisNow().slice(0, 10);

/** Lundi de la semaine qui contient `iso`. */
export function mondayOf(iso: string): string {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return addDaysIso(iso, -((day + 6) % 7));
}

export function fmtDate(iso: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }): string {
  if (!FORMATS.date!.test(iso.slice(0, 10))) return "—";
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", ...opts }).format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));
}

/** « 27 nov. 14:30 » à partir d'une heure murale. */
export const fmtStamp = (wall: string) => `${fmtDate(wall, { day: "numeric", month: "short" })} ${wall.slice(11, 16)}`;

/* --- Factures -------------------------------------------------------------- */

export const VAT_RATES = [
  ["0", "0 % (TVA non applicable)"],
  ["20", "20 %"],
  ["10", "10 %"],
  ["5.5", "5,5 %"],
] as const;

export const INVOICE_STATUSES = [
  ["brouillon", "Brouillon"],
  ["emise", "Émise"],
  ["payee", "Payée"],
] as const;

/** Montants en centimes entiers : aucun flottant ne traîne dans un total. */
export function totals(lines: readonly Line[], vatRate: number) {
  const ht = lines.reduce((sum, l) => sum + Math.round(l.qty * l.unitCents), 0);
  const vat = Math.round((ht * vatRate) / 100);
  return { ht, vat, ttc: ht + vat };
}

/** « 1 234,50 » ou « 1234.5 » → 1234.5 ; vide ou illisible → NaN. */
export function parseAmount(raw: string): number {
  const s = raw.replace(/[\s €]/g, "").replace(",", ".");
  return s === "" ? NaN : Number(s);
}

const EUR = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
export const euros = (cents: number) => EUR.format(cents / 100);

/* --- Parties d'une facture ------------------------------------------------- */


export function sellerParty(): Party {
  return {
    name: resolve(legalIdentity.legalName) ?? site.name,
    address: [...(resolve(legalIdentity.address) ?? [])],
    siret: resolve(legalIdentity.siret) ?? "",
    vat: resolve(legalIdentity.vat) ?? "",
    extra: [site.email.contact, resolve(site.phone) ?? ""].filter(Boolean),
  };
}

export function clientParty(c: Contact): Party {
  return {
    name: c.company,
    address: c.address.split("\n").map((l) => l.trim()).filter(Boolean),
    siret: c.siret,
    vat: c.vat,
    extra: [c.person].filter(Boolean),
  };
}
