import Link from "next/link";
import { Badge, Empty, NewButton, PageHead, Progress } from "@/components/crm/ui";
import { list } from "@/lib/crm/db";
import { fmtDate, labelOf, progressOf, PROJECT_STATUSES, today, type Contact, type Project } from "@/lib/crm/model";
import { crmPath, requireUser, team } from "@/lib/crm/session";

export const metadata = { title: "Projets" };

const ORDER = PROJECT_STATUSES.map(([k]) => k as string);

export default async function ProjectsPage() {
  await requireUser();
  const [projects, contacts, members] = await Promise.all([list<Project>("project"), list<Contact>("contact"), team()]);
  const company = new Map(contacts.map((c) => [c.id, c.company]));
  const name = new Map(members.map((m) => [m.id, m.name]));
  const sorted = projects.sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || (a.deadline || "9").localeCompare(b.deadline || "9"));
  const now = today();

  return (
    <>
      <PageHead title="Projets">
        <NewButton href="/projets/nouveau">Nouveau projet</NewButton>
      </PageHead>
      {sorted.length ? (
        <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {sorted.map((p) => {
            const late = p.deadline && p.deadline < now && p.status !== "termine";
            return (
              <li key={p.id} className="border border-rule p-5">
                <div className="flex items-start justify-between gap-3">
                  <Link href={crmPath(`/projets/${p.id}`)} className="link text-lg font-semibold">{p.name}</Link>
                  <Badge tone={p.status === "en_cours" ? "signal" : p.status === "termine" ? "ok" : "plain"}>
                    {labelOf(PROJECT_STATUSES, p.status)}
                  </Badge>
                </div>
                <p className="mt-1 text-ink-3">{company.get(p.contactId) ?? "Projet interne"}</p>
                <div className="mt-4"><Progress value={progressOf(p)} /></div>
                <p className={`mt-3 text-[0.875rem] ${late ? "text-danger" : "text-ink-2"}`}>
                  {p.deadline ? `Échéance ${fmtDate(p.deadline)}` : "Sans échéance"}
                  {p.members?.length ? ` · ${p.members.map((m) => name.get(m)).filter(Boolean).join(", ")}` : ""}
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty>Aucun projet pour l&apos;instant.</Empty>
      )}
    </>
  );
}
