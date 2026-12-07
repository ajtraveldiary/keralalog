/**
 * The signed-in admin, set by the admin layout's middleware and read by every
 * admin loader and action (for audit rows). No default value: reading it
 * outside /admin throws instead of acting as nobody.
 */
import { createContext, data, type MiddlewareFunction, type RouterContextProvider } from "react-router";
import { env } from "cloudflare:workers";

import {
  AccessDeniedError,
  assertSameOrigin,
  authenticateAdmin,
  readAccessConfig,
  type AdminUser,
} from "@/lib/server/access.server";

export const adminUserContext = createContext<AdminUser>();

export function getAdminUser(context: Readonly<RouterContextProvider>): AdminUser {
  return context.get(adminUserContext);
}

/**
 * Refuses the request with 403 unless Cloudflare Access signed it in, and
 * refuses changes posted from other sites.
 */
export const requireAdmin: MiddlewareFunction<Response> = async ({ request, context }) => {
  try {
    assertSameOrigin(request);
    const user = await authenticateAdmin(request, {
      config: readAccessConfig(env),
      isDev: import.meta.env.DEV,
    });
    context.set(adminUserContext, user);
  } catch (error) {
    if (error instanceof AccessDeniedError) {
      throw data({ message: error.message }, { status: 403, statusText: "Sign-in required" });
    }
    throw error;
  }
};
