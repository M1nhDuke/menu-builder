import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

export default createMiddleware(routing);

export const config = {
  // Skip API routes, public menu routes (/m, /q: language comes from the restaurant),
  // Next internals and files with an extension.
  matcher: "/((?!api|m/|q/|_next|_vercel|.*\\..*).*)",
};
