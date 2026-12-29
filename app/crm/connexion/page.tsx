import { redirect } from "next/navigation";
import { LogoMark } from "@/components/logo";
import { ActionForm } from "@/components/crm/client";
import { login } from "@/lib/crm/actions";
import { crmPath, currentUser } from "@/lib/crm/session";

export const metadata = { title: "Connexion" };

export default async function LoginPage() {
  if (await currentUser()) redirect(crmPath());
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4 py-16">
      <LogoMark className="h-10 w-10" />
      <h1 className="display d3 mt-6">Espace interne</h1>
      <ActionForm action={login} className="mt-8 grid gap-5">
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" name="email" type="email" autoComplete="username" required className="field mt-2" />
        </div>
        <div>
          <label htmlFor="password" className="label">Mot de passe</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required className="field mt-2" />
        </div>
        <div>
          <label htmlFor="code" className="label">Code Google Authenticator</label>
          <input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,7}"
            maxLength={7}
            required
            className="field mt-2 mono tracking-[0.3em]"
          />
        </div>
        <button className="btn justify-center">Se connecter</button>
      </ActionForm>
      <p className="mt-8 text-[0.875rem] text-ink-3">
        Pas encore de compte ? Demandez à un membre de l&apos;équipe de vous inviter depuis la page Équipe : vous recevrez un
        lien personnel pour créer votre accès.
      </p>
    </main>
  );
}
