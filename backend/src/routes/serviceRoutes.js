import express from "express";
import * as services from "../controllers/servicesController.js";
import * as types from "../controllers/accidentTypesController.js";
import { authenticate, requireAnyPermission, requirePermission } from "../middleware/authMiddleware.js";
import { P } from "../config/permissions.js";
import { asyncHandler } from "../utils/http.js";

// Mounted at /admin/services and /admin/accident-types. Staff read both lists
// (to call in a service, or to correct a report's type); admins keep them.
const read = requireAnyPermission(P.MANAGE_SERVICES, P.MANAGE_ACCIDENT_TYPES, P.WORK_REPORTS, P.MANAGE_REPORTS);

export const serviceRoutes = express.Router();
serviceRoutes.use(authenticate);
const manageServices = requirePermission(P.MANAGE_SERVICES);
serviceRoutes.get("/", read, asyncHandler(services.getServices));
serviceRoutes.get("/:id", read, asyncHandler(services.getService));
serviceRoutes.post("/", manageServices, asyncHandler(services.createService));
serviceRoutes.put("/:id", manageServices, asyncHandler(services.editService));
serviceRoutes.put("/:id/activate", manageServices, asyncHandler(services.activateService));
serviceRoutes.put("/:id/deactivate", manageServices, asyncHandler(services.deactivateService));
serviceRoutes.put("/:id/restore", manageServices, asyncHandler(services.restoreDeletedService));
serviceRoutes.delete("/:id", manageServices, asyncHandler(services.deleteService));

export const typeRoutes = express.Router();
typeRoutes.use(authenticate);
const manageTypes = requirePermission(P.MANAGE_ACCIDENT_TYPES);
typeRoutes.get("/", read, asyncHandler(types.getTypes));
typeRoutes.get("/:id", read, asyncHandler(types.getType));
typeRoutes.post("/", manageTypes, asyncHandler(types.createType));
typeRoutes.put("/:id", manageTypes, asyncHandler(types.editType));
typeRoutes.put("/:id/activate", manageTypes, asyncHandler(types.activateType));
typeRoutes.put("/:id/deactivate", manageTypes, asyncHandler(types.deactivateType));
typeRoutes.put("/:id/restore", manageTypes, asyncHandler(types.restoreDeletedType));
typeRoutes.delete("/:id", manageTypes, asyncHandler(types.deleteType));
