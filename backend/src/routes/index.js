import authRoutes from "./authRoutes.js";
import adminRoutes from "./adminRoutes.js";
import healthRoutes from "./healthRoutes.js";
import reportRoutes from "./reportRoutes.js";
import { serviceRoutes, typeRoutes } from "./serviceRoutes.js";
import meRoutes from "./meRoutes.js";
import publicRoutes from "./publicRoutes.js";
import statisticsRoutes from "./statisticsRoutes.js";

export { authRoutes, healthRoutes, publicRoutes };

// Every router whose routes must each declare a permission (test/rbac.test.js
// checks this). The more specific paths come first, so each request is
// authenticated once.
export const guardedRouters = {
  "/me": meRoutes,
  "/admin/reports": reportRoutes,
  "/admin/services": serviceRoutes,
  "/admin/accident-types": typeRoutes,
  "/admin/statistics": statisticsRoutes,
  "/admin": adminRoutes,
};
