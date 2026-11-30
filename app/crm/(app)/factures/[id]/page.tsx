import { notFound } from "next/navigation";
import { ActionForm, InvoiceLines, PrintButton } from "@/components/crm/client";
import { InvoiceDoc, PageHead } from "@/components/crm/ui";
import { deleteInvoice, invoiceAction, saveInvoice } from "@/lib/crm/actions";
import { get, list } from "@/lib/crm/db";
import { clientParty, fmtDate, sellerParty, today, VAT_RATES, type Contact, type Invoice } from "@/lib/crm/model";
import { requireUser } from "@/lib/crm/session";
import { addDaysIso } from "@/lib/time";

export const metadata = { title: "Facture" };

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const found = id === "nouveau" ? undefined : await get<Invoice>("invoice", id);
  if (id !== "nouveau" && !found) notFound();
  const contacts = (await list<Contact>("contact")).sort((a, b) => a.company.localeCompare(b.company, "fr"));

  const seller = sellerParty();
  const inv: Invoice = found ?? {
    id: "",
    createdAt: "",
    status: "brouillon",
    contactId: "",
    period: "",
    // 30 jours : le délai de paiement par défaut du Code de commerce.
    dueDate: addDaysIso(today(), 30),
    // En franchise en base, la mention de l'émetteur l'indique : pas de TVA.
    vatRate: /293 B/.test(seller.vat) ? 0 : 20,
    lines: [],
    notes: "",
  };
  const contact = contacts.find((c) => c.id === inv.contactId);
  const draft = inv.status === "brouillon";

  return (
    <>
      <PageHead title={inv.number ? `Facture ${inv.number}` : found ? "Brouillon de facture" : "Nouvelle facture"} back="/factures">
        {found && draft ? (
          <>
            <ActionForm action={invoiceAction} confirm="Émettre la facture ? Elle recevra son numéro définitif et ne pourra plus être modifiée.">
              <input type="hidden" name="id" value={inv.id} />
              <button name="op" value="issue" className="btn">Émettre</button>
            </ActionForm>
            <ActionForm action={deleteInvoice} confirm="Supprimer ce brouillon ?">
              <input type="hidden" name="id" value={inv.id} />
              <button className="btn btn-ghost text-danger">Supprimer</button>
            </ActionForm>
          </>
        ) : null}
        {inv.status === "emise" ? (
          <ActionForm action={invoiceAction} className="flex items-end gap-2">
            <input type="hidden" name="id" value={inv.id} />
            <label className="label">
              Payée le
              <input type="date" name="paidAt" defaultValue={today()} className="field mt-1 py-2" />
            </label>
            <button name="op" value="paid" className="btn">Marquer payée</button>
          </ActionForm>
        ) : null}
        {inv.status === "payee" ? (
          <ActionForm action={invoiceAction}>
            <input type="hidden" name="id" value={inv.id} />
            <span className="label mr-3">Payée le {fmtDate(inv.paidAt ?? "")}</span>
            <button name="op" value="unpaid" className="btn btn-ghost">Annuler le paiement</button>
          </ActionForm>
        ) : null}
        {found && !draft ? <PrintButton /> : null}
      </PageHead>

      <div className="grid gap-10 2xl:grid-cols-2">
        {draft ? (
          <ActionForm action={saveInvoice} className="grid content-start gap-5 sm:grid-cols-2 print:hidden">
            <input type="hidden" name="id" value={inv.id} />
            <div className="col-span-full">
              <label htmlFor="contactId" className="label">Client *</label>
              <select id="contactId" name="contactId" required defaultValue={inv.contactId} className="field mt-2">
                <option value="">—</option>
                {contacts.map((c) => <option key={c.id} value={c.id}>{c.company}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="period" className="label">Date ou période de la prestation</label>
              <input id="period" name="period" defaultValue={inv.period} placeholder="Novembre 2026" className="field mt-2" />
            </div>
            <div>
              <label htmlFor="dueDate" className="label">Échéance *</label>
              <input id="dueDate" name="dueDate" type="date" required defaultValue={inv.dueDate} className="field mt-2" />
            </div>
            <div>
              <label htmlFor="vatRate" className="label">TVA</label>
              <select id="vatRate" name="vatRate" defaultValue={String(inv.vatRate)} className="field mt-2">
                {VAT_RATES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
              </select>
            </div>
            <InvoiceLines initial={inv.lines.map((l) => ({ label: l.label, qty: String(l.qty), price: String(l.unitCents / 100) }))} />
            <div className="col-span-full">
              <label htmlFor="notes" className="label">Notes (coordonnées bancaires, conditions…)</label>
              <textarea id="notes" name="notes" rows={3} defaultValue={inv.notes} className="field mt-2" />
            </div>
            <div className="col-span-full">
              <button className="btn">{found ? "Enregistrer le brouillon" : "Créer le brouillon"}</button>
            </div>
          </ActionForm>
        ) : null}

        {found ? (
          <InvoiceDoc
            inv={inv}
            seller={inv.seller ?? seller}
            client={inv.client ?? (contact ? clientParty(contact) : { name: "Client à choisir", address: [], siret: "", vat: "", extra: [] })}
          />
        ) : null}
      </div>
    </>
  );
}
