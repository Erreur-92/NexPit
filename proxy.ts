import { NextResponse, type NextRequest } from "next/server";

/**
 * Chemin caché de l'espace interne.
 *
 * Les pages vivent dans app/crm, mais ne sont servies que sous le chemin tiré
 * de CRM_PATH : le dépôt est public, un nom de dossier ne cacherait rien.
 * L'adresse interne /crm répond exactement comme une page inexistante, et
 * sans CRM_PATH valable l'espace est tout simplement éteint.
 *
 * Ce n'est qu'une première couche : l'accès reste gardé par mot de passe et
 * double authentification.
 */
export function proxy(req: NextRequest) {
  const secret = process.env.CRM_PATH ?? "";
  const { pathname } = req.nextUrl;
  const under = (base: string) => pathname === base || pathname.startsWith(`${base}/`);

  if (/^[A-Za-z0-9_-]{16,}$/.test(secret) && under(`/${secret}`)) {
    const url = req.nextUrl.clone();
    url.pathname = `/crm${pathname.slice(secret.length + 1)}`;
    const res = NextResponse.rewrite(url);
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    res.headers.set("Referrer-Policy", "no-referrer");
    return res;
  }
  if (under("/crm")) {
    const url = req.nextUrl.clone();
    url.pathname = "/introuvable";
    return NextResponse.rewrite(url);
  }
  return NextResponse.next();
}

export const config = {
  // /crm est listé à part : sans cela, /crm/x.png échapperait au filtre des
  // fichiers et atteindrait les pages internes sans passer par ici.
  matcher: ["/((?!_next/|api/|.*\\.[A-Za-z0-9]+$).*)", "/crm", "/crm/:path*"],
};
