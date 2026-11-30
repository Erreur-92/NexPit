import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, DeleteButton, PageHead, Progress, RecordForm } from "@/components/crm/ui";
import { get, list } from "@/lib/crm/db";
import { euros, fmtDate, fmtStamp, INVOICE_STATUSES, labelOf, progressOf, totals, type CalEvent, type Contact, type Invoice, type Project } from "@/lib/crm/model";
import { crmPath, requireUser, team } from "@/lib/crm/session";

export const metadata = { title: "Fiche contact" };

export default async function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const contact = id === "nouveau" ? undefined : await get<Contact>("contact", id);
  if (id !== "nouveau" && !contact) notFound();

  const [members, invoices, projects, events] = await Promise.all([
    team(),
    list<Invoice>("invoice"),
    list<Project>("project"),
    list<CalEvent>("event"),
  ]);
  const mine = <T extends { contactId: string }>(rows: T[]) => (contact ? rows.filter((r) => r.contactId === contact.id) : []);

  return (
    <>
      <PageHead title={contact?.company ?? "Nouvelle fiche"} back="/contacts">
        {contact ? <DeleteButton kind="contact" id={contact.id} what={`la fiche ${contact.company}`} /> : null}
      </PageHead>
      <div className="grid gap-10 xl:grid-cols-[1fr_22rem]">
        <RecordForm kind="contact" record={contact} contacts={[]} members={members} />
        {contact ? (
          <aside className="grid content-start gap-8">
            {contact.website ? (
              <a href={contact.website} target="_blank" rel="noopener noreferrer" className="link">{contact.website}</a>
            ) : null}
            <section>
              <h2 className="label text-ink">Projets</h2>
              <ul className="mt-2 grid gap-3">
                {mine(projects).map((p) => (
                  <li key={p.id}>
                    <Link href={crmPath(`/projets/${p.id}`)} className="link">{p.name}</Link>
                    <Progress value={progressOf(p)} />
                  </li>
                ))}
              </ul>
            </section>
            <section>
              <h2 className="label text-ink">Factures</h2>
              <ul className="mt-2 divide-y divide-rule">
                {mine(invoices).map((i) => (
                  <li key={i.id} className="flex justify-between gap-2 py-2">
                    <Link href={crmPath(`/factures/${i.id}`)} className="link">{i.number ?? "Brouillon"}</Link>
                    <span>{euros(totals(i.lines, i.vatRate).ttc)} <Badge>{labelOf(INVOICE_STATUSES, i.status)}</Badge></span>
                  </li>
                ))}
              </ul>
            </section>
            <section>
              <h2 className="label text-ink">Rendez-vous</h2>
              <ul className="mt-2 grid gap-1">
                {mine(events).map((e) => (
                  <li key={e.id}>
                    <span className="mono">{fmtStamp(e.start)}</span>{" "}
                    <Link href={crmPath(`/agenda/${e.id}`)} className="link">{e.title}</Link>
                  </li>
                ))}
              </ul>
            </section>
            <p className="label">Créée le {fmtDate(contact.createdAt)}</p>
          </aside>
        ) : null}
      </div>
    </>
  );
}
