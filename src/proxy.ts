import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = ["/entrar", "/cadastro", "/recuperar-senha", "/redefinir-senha"];

/**
 * Proteção de rotas privadas: sem cookie de sessão, redireciona para o login.
 * A validade da sessão é sempre verificada no servidor (API e layout autenticado).
 */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const hasSession = req.cookies.has("ra_session");
  const isPublic = PUBLIC.some((p) => pathname.startsWith(p));
  if (!hasSession && !isPublic) {
    const url = req.nextUrl.clone();
    url.pathname = "/entrar";
    url.search = pathname !== "/" ? `?next=${encodeURIComponent(pathname)}` : "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|icons|manifest.webmanifest|sw.js|offline.html).*)"],
};
