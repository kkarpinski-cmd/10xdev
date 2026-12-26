import { defineMiddleware } from "astro:middleware";
import { inviteTokenFromPath, rememberInvite } from "@/lib/invite-cookie";
import { namePagePath, safeNextPath } from "@/lib/next-path";
import { getMyName } from "@/lib/services/profiles";
import { createClient } from "@/lib/supabase";

const PROTECTED_ROUTES = ["/dashboard", "/bands", "/invite", "/account"];
const NAME_PAGE = "/account/name";

export const onRequest = defineMiddleware(async (context, next) => {
  const supabase = createClient(context.request.headers, context.cookies);

  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    context.locals.user = user ?? null;
  } else {
    context.locals.user = null;
  }

  const onNamePage = context.url.pathname.startsWith(NAME_PAGE);
  if (PROTECTED_ROUTES.some((route) => context.url.pathname.startsWith(route))) {
    if (!context.locals.user) {
      const opened = onNamePage ? safeNextPath(context.url.searchParams.get("next")) : context.url.pathname;
      rememberInvite(context.cookies, context.url, inviteTokenFromPath(opened));
      return context.redirect("/auth/signin");
    }

    // Accounts from before names existed give theirs once. A failed check must not close the app.
    const name = supabase
      ? await getMyName(supabase).catch((reason: unknown) => {
          // eslint-disable-next-line no-console -- the only trace of an unexpected database error
          console.error("Could not read the name", reason);
          return undefined;
        })
      : undefined;
    if (name === null && !onNamePage) {
      return context.redirect(namePagePath(context.url.pathname + context.url.search));
    }
    if (typeof name === "string" && onNamePage) {
      return context.redirect(safeNextPath(context.url.searchParams.get("next")));
    }
  }

  return next();
});
