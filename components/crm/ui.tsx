import Link from "next/link";
import type { ReactNode } from "react";
import { deleteRecord, saveRecord } from "@/lib/crm/actions";
import type { Row } from "@/lib/crm/db";
import {
  euros,
  fmtDate,
  followUpOf,
  MODULES,
  totals,
  type Contact,
  type Field,
  type Invoice,
  type Member,
  type ModuleKind,
  type Party,
  type Tone,
} from "@/lib/crm/model";
import { crmPath } from "@/lib/crm/session";
import { ActionForm } from "./client";

/** Pièces d'interface partagées par les pages de l'espace interne. */

export function PageHead({ title, back, children }: { title: string; back?: string; children?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-6 print:hidden">
      <div>
        {back ? (
          <Link href={crmPath(back)} className="label link">
            ← Retour
          </Link>
        ) : null}
        <h1 className="display d3 mt-2">{title}</h1>
      </div>
      {children ? <div className="flex flex-wrap items-start gap-3">{children}</div> : null}
    </header>
  );
}

export function NewButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={crmPath(href)} className="btn">
      {children}
    </Link>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="border border-dashed border-rule-strong p-6 text-ink-3">{children}</p>;
}

export function Badge({ children, tone = "plain" }: { children: ReactNode; tone?: Tone }) {
  const tones = {
    plain: "border-rule-strong text-ink-2",
    ink: "border-ink bg-ink text-paper",
    muted: "border-rule bg-paper-edge text-ink-3",
    signal: "border-signal-deep bg-signal text-ink",
    ok: "border-ok text-ok",
    danger: "border-danger text-danger",
  };
  return <span className={`label inline-block border px-2 py-0.5 ${tones[tone]}`}>{children}</span>;
}

export function FollowUpBadge({ contact }: { contact: Contact }) {
  const state = followUpOf(contact);
  return state ? <Badge tone={state.tone}>{state.label}</Badge> : null;
}

export function Progress({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-3">
      <div className="h-2 flex-1 bg-paper-edge" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full bg-ink" style={{ width: `${value}%` }} />
      </div>
      <span className="mono w-10 text-right">{value}%</span>
    </div>
  );
}

/** Formulaire d'une fiche, construit depuis la liste de champs du module. */
export function RecordForm({
  kind,
  record,
  contacts,
  members,
}: {
  kind: ModuleKind;
  record?: Row;
  contacts: Contact[];
  members: Member[];
}) {
  const fields: readonly Field[] = MODULES[kind].fields;
  return (
    <ActionForm action={saveRecord} className="grid gap-5 sm:grid-cols-2">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={record?.id ?? ""} />
      {fields.map((f) => (
        <FieldInput key={f.name} field={f} value={record?.[f.name]} contacts={contacts} members={members} />
      ))}
      <div className="col-span-full">
        <button className="btn">{record ? "Enregistrer" : "Créer"}</button>
      </div>
    </ActionForm>
  );
}

function FieldInput({
  field: f,
  value,
  contacts,
  members,
}: {
  field: Field;
  value: unknown;
  contacts: Contact[];
  members: Member[];
}) {
  const id = `f-${f.name}`;
  const text = typeof value === "string" ? value : "";

  if (f.type === "users") {
    const chosen = Array.isArray(value) ? (value as string[]) : [];
    return (
      <fieldset className="col-span-full">
        <legend className="label">{f.label}</legend>
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
          {members.map((m) => (
            <label key={m.id} className="flex items-center gap-2">
              <input type="checkbox" name={f.name} value={m.id} defaultChecked={chosen.includes(m.id)} className="h-4 w-4 accent-ink" />
              {m.name}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  const common = { id, name: f.name, required: f.required, className: "field mt-2" };
  const options = f.type === "contact" ? contacts.map((c) => [c.id, c.company] as const) : f.options;
  let input: ReactNode;
  if (f.type === "textarea") input = <textarea {...common} rows={4} defaultValue={text} />;
  else if (options) {
    input = (
      <select {...common} defaultValue={text || (f.required ? options[0]?.[0] : "")}>
        {f.required ? null : <option value="">—</option>}
        {options.map(([k, label]) => (
          <option key={k} value={k}>
            {label}
          </option>
        ))}
      </select>
    );
  } else input = <input {...common} type={f.type ?? "text"} defaultValue={text} />;

  return (
    <div className={f.type === "textarea" ? "col-span-full" : ""}>
      <label htmlFor={id} className="label">
        {f.label}
        {f.required ? " *" : ""}
      </label>
      {input}
    </div>
  );
}

export function DeleteButton({ kind, id, what }: { kind: ModuleKind; id: string; what: string }) {
  return (
    <ActionForm action={deleteRecord} confirm={`Supprimer définitivement ${what} ?`}>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <button className="btn btn-ghost text-danger">Supprimer</button>
    </ActionForm>
  );
}

/* --- Document de facture --------------------------------------------------- */

function PartyBlock({ title, party }: { title: string; party: Party }) {
  // Soit la mention de franchise (« TVA non applicable… »), soit un numéro à préfixer.
  const vat = party.vat && (/non applicable/i.test(party.vat) ? party.vat : `N° TVA : ${party.vat}`);
  return (
    <div>
      <p className="label">{title}</p>
      <p className="mt-2 font-semibold">{party.name || "—"}</p>
      {[...party.address, ...party.extra].map((l, i) => (
        <p key={i}>{l}</p>
      ))}
      {party.siret ? <p>SIRET : {party.siret}</p> : null}
      {vat ? <p>{vat}</p> : null}
    </div>
  );
}

export function InvoiceDoc({ inv, seller, client }: { inv: Invoice; seller: Party; client: Party }) {
  const t = totals(inv.lines, inv.vatRate);
  return (
    <article className="border border-rule bg-white p-6 text-[0.9375rem] sm:p-10 print:border-0 print:p-0">
      <header className="flex flex-wrap items-start justify-between gap-6">
        <div>
          <h2 className="display d3">{inv.number ? `Facture ${inv.number}` : "Brouillon de facture"}</h2>
          {inv.number ? null : <p className="mt-2 text-danger">Sans valeur tant qu&apos;elle n&apos;est pas émise.</p>}
        </div>
        <dl className="text-right">
          <dt className="label">Date d&apos;émission</dt>
          <dd>{inv.issueDate ? fmtDate(inv.issueDate) : "—"}</dd>
          <dt className="label mt-2">Échéance</dt>
          <dd>{fmtDate(inv.dueDate)}</dd>
        </dl>
      </header>

      <div className="mt-8 grid gap-8 sm:grid-cols-2">
        <PartyBlock title="Émetteur" party={seller} />
        <PartyBlock title="Client" party={client} />
      </div>

      {inv.period ? <p className="mt-8">Prestation : {inv.period}</p> : null}

      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[30rem] border-collapse">
          <thead>
            <tr className="border-b border-ink text-left">
              <th className="label py-2">Désignation</th>
              <th className="label py-2 text-right">Qté</th>
              <th className="label py-2 text-right">P.U. HT</th>
              <th className="label py-2 text-right">Total HT</th>
            </tr>
          </thead>
          <tbody>
            {inv.lines.map((l, i) => (
              <tr key={i} className="border-b border-rule">
                <td className="py-2 pr-4">{l.label}</td>
                <td className="py-2 text-right">{l.qty.toLocaleString("fr-FR")}</td>
                <td className="py-2 text-right">{euros(l.unitCents)}</td>
                <td className="py-2 text-right">{euros(Math.round(l.qty * l.unitCents))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dl className="ml-auto mt-6 grid max-w-xs grid-cols-2 gap-y-1">
        <dt>Total HT</dt>
        <dd className="text-right">{euros(t.ht)}</dd>
        <dt>TVA {inv.vatRate.toLocaleString("fr-FR")} %</dt>
        <dd className="text-right">{euros(t.vat)}</dd>
        <dt className="border-t border-ink pt-1 font-semibold">Total TTC</dt>
        <dd className="border-t border-ink pt-1 text-right font-semibold">{euros(t.ttc)}</dd>
      </dl>

      {inv.notes ? <p className="mt-8 whitespace-pre-line">{inv.notes}</p> : null}

      <footer className="mt-10 border-t border-rule pt-4 text-[0.8125rem] leading-relaxed text-ink-2">
        <p>Opération : prestation de services. Paiement au plus tard le {fmtDate(inv.dueDate, { dateStyle: "long" })}. Pas d&apos;escompte pour paiement anticipé.</p>
        <p>
          Tout retard de paiement entraîne des pénalités au taux de trois fois le taux d&apos;intérêt légal, ainsi qu&apos;une
          indemnité forfaitaire pour frais de recouvrement de 40 € (art. L441-10 et D441-5 du Code de commerce).
        </p>
      </footer>
    </article>
  );
}
