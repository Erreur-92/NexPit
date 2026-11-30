import Link from "next/link";
import { LogoMark } from "@/components/logo";
import { ActionForm } from "@/components/crm/client";
import { logout } from "@/lib/crm/actions";
import { crmPath, requireUser } from "@/lib/crm/session";

const NAV = [
  ["", "Tableau de bord"],
  ["/agenda", "Agenda"],
  ["/projets", "Projets"],
  ["/contacts", "Contacts"],
  ["/factures", "Factures"],
  ["/chat", "Chat"],
  ["/equipe", "Équipe"],
] as const;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireUser();
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[13rem_1fr]">
      <nav className="border-b border-rule bg-paper-sunk px-4 py-4 lg:min-h-screen lg:border-b-0 lg:border-r print:hidden">
        <Link href={crmPath()} className="flex items-center gap-2 font-semibold">
          <LogoMark className="h-6 w-6" /> NexPit
        </Link>
        <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 lg:mt-8 lg:flex-col">
          {NAV.map(([href, label]) => (
            <li key={href}>
              <Link href={crmPath(href)} className="link">
                {label}
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex items-center gap-4 lg:mt-10 lg:block">
          <p className="label">{me.name}</p>
          <ActionForm action={logout}>
            <button className="link text-[0.875rem] lg:mt-2">Se déconnecter</button>
          </ActionForm>
        </div>
      </nav>
      <main className="min-w-0 px-4 py-6 sm:px-8 sm:py-8">{children}</main>
    </div>
  );
}
