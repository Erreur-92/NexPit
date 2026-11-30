import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { LogoMark } from "@/components/logo";
import { ActionForm } from "@/components/crm/client";
import { acceptInvite, bootstrap } from "@/lib/crm/actions";
import { get, list } from "@/lib/crm/db";
import type { Invite } from "@/lib/crm/model";
import { otpauthUri, sha256 } from "@/lib/crm/security";

export const metadata = { title: "Créer mon accès" };

function Input({ name, label, type = "text", auto }: { name: string; label: string; type?: string; auto?: string }) {
  return (
    <div>
      <label htmlFor={name} className="label">{label}</label>
      <input id={name} name={name} type={type} autoComplete={auto} required className="field mt-2" />
    </div>
  );
}

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ jeton?: string }> }) {
  const { jeton } = await searchParams;

  if (typeof jeton !== "string" || !jeton) {
    // Sans invitation : seule l'installation du tout premier compte est possible.
    if (!process.env.CRM_SETUP_KEY || (await list("user", 1)).length > 0) notFound();
    return (
      <Shell title="Installation">
        <p className="text-ink-2">Aucun compte n&apos;existe encore. La clé d&apos;installation est la valeur de CRM_SETUP_KEY.</p>
        <ActionForm action={bootstrap} className="mt-8 grid gap-5">
          <Input name="key" label="Clé d'installation" type="password" auto="off" />
          <Input name="name" label="Votre nom" auto="name" />
          <Input name="email" label="Votre email" type="email" auto="email" />
          <button className="btn justify-center">Continuer</button>
        </ActionForm>
      </Shell>
    );
  }

  const invite = await get<Invite>("invite", sha256(jeton));
  if (!invite || invite.expiresAt < new Date().toISOString()) {
    return (
      <Shell title="Lien expiré">
        <p className="text-ink-2">Cette invitation a expiré ou a déjà servi. Demandez-en une nouvelle à un collègue.</p>
      </Shell>
    );
  }

  // QR généré ici, côté serveur : le secret ne transite par aucun service tiers.
  const qr = await QRCode.toString(otpauthUri(invite.totpSecret, invite.email), { type: "svg", margin: 1 });

  return (
    <Shell title={`Bienvenue, ${invite.name}`}>
      <ol className="grid gap-8">
        <li>
          <p className="label">1 · Double authentification</p>
          <p className="mt-2 text-ink-2">
            Dans Google Authenticator, touchez « + » puis « Scanner un QR code ».
          </p>
          <div className="mt-4 w-48 border border-rule bg-white p-2" dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="mt-3 text-[0.875rem] text-ink-3">
            Sans appareil photo : « Saisir une clé de configuration », puis
          </p>
          <p className="mono mt-1 break-all">{invite.totpSecret.match(/.{1,4}/g)?.join(" ")}</p>
        </li>
        <li>
          <p className="label">2 · Mot de passe et premier code</p>
          <p className="mt-2 text-[0.875rem] text-ink-3">
            12 caractères minimum, avec minuscule, majuscule, chiffre et caractère spécial. Un gestionnaire de mots de passe est l&apos;idéal.
          </p>
          <ActionForm action={acceptInvite} className="mt-4 grid gap-5">
            <input type="hidden" name="token" value={jeton} />
            <input type="email" name="username" value={invite.email} autoComplete="username" readOnly hidden />
            <Input name="password" label="Mot de passe" type="password" auto="new-password" />
            <Input name="password2" label="Confirmation" type="password" auto="new-password" />
            <Input name="code" label="Code à 6 chiffres affiché dans l'application" auto="one-time-code" />
            <button className="btn justify-center">Créer mon accès</button>
          </ActionForm>
        </li>
      </ol>
    </Shell>
  );
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto min-h-screen max-w-md px-4 py-16">
      <LogoMark className="h-10 w-10" />
      <h1 className="display d3 mb-8 mt-6">{title}</h1>
      {children}
    </main>
  );
}
