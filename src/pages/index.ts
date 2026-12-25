import type { APIRoute } from "astro";

export const GET: APIRoute = (context) => context.redirect(context.locals.user ? "/dashboard" : "/auth/signin");
