import { notFound } from "next/navigation";
import { ActionForm } from "@/components/crm/client";
import { DeleteButton, PageHead, Progress, RecordForm } from "@/components/crm/ui";
import { taskAction } from "@/lib/crm/actions";
import { get, list } from "@/lib/crm/db";
import { progressOf, type Contact, type Project } from "@/lib/crm/model";
import { requireUser, team } from "@/lib/crm/session";

export const metadata = { title: "Projet" };

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const project = id === "nouveau" ? undefined : await get<Project>("project", id);
  if (id !== "nouveau" && !project) notFound();
  const [contacts, members] = await Promise.all([list<Contact>("contact"), team()]);
  const name = new Map(members.map((m) => [m.id, m.name]));

  return (
    <>
      <PageHead title={project?.name ?? "Nouveau projet"} back="/projets">
        {project ? <DeleteButton kind="project" id={project.id} what={`le projet ${project.name}`} /> : null}
      </PageHead>
      <div className="grid gap-10 xl:grid-cols-[1fr_26rem]">
        <RecordForm kind="project" record={project} contacts={contacts} members={members} />
        {project ? (
          <section>
            <h2 className="label text-ink">Tâches</h2>
            <div className="mt-3"><Progress value={progressOf(project)} /></div>
            <ul className="mt-4 divide-y divide-rule border-y border-rule">
              {(project.tasks ?? []).map((t) => (
                <li key={t.id} className="flex items-center gap-3 py-2">
                  <ActionForm action={taskAction}>
                    <input type="hidden" name="project" value={project.id} />
                    <input type="hidden" name="task" value={t.id} />
                    <button name="op" value="toggle" className="h-5 w-5 border border-ink text-center text-[0.75rem] leading-none" aria-label={t.done ? `Rouvrir « ${t.title} »` : `Terminer « ${t.title} »`}>
                      {t.done ? "✓" : ""}
                    </button>
                  </ActionForm>
                  <span className={`flex-1 ${t.done ? "text-ink-3 line-through" : ""}`}>
                    {t.title}
                    {t.assignee && name.get(t.assignee) ? <span className="text-ink-3"> · {name.get(t.assignee)}</span> : null}
                  </span>
                  <ActionForm action={taskAction}>
                    <input type="hidden" name="project" value={project.id} />
                    <input type="hidden" name="task" value={t.id} />
                    <button name="op" value="remove" className="text-ink-3 hover:text-danger" aria-label={`Supprimer « ${t.title} »`}>×</button>
                  </ActionForm>
                </li>
              ))}
            </ul>
            <ActionForm action={taskAction} resetOnOk className="mt-4 grid gap-2">
              <input type="hidden" name="project" value={project.id} />
              <input name="title" required placeholder="Nouvelle tâche" aria-label="Nouvelle tâche" className="field" />
              <div className="flex gap-2">
                <select name="assignee" aria-label="Attribuée à" className="field" defaultValue="">
                  <option value="">Personne</option>
                  {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
                <button name="op" value="add" className="btn">Ajouter</button>
              </div>
            </ActionForm>
          </section>
        ) : null}
      </div>
    </>
  );
}
