import express from "express";
import * as reports from "../controllers/reportsController.js";
import { authenticate, requireAnyPermission, requirePermission } from "../middleware/authMiddleware.js";
import { P } from "../config/permissions.js";
import { asyncHandler } from "../utils/http.js";

// Mounted at /admin/reports. Service staff work their service's reports; admins
// work everything. The handlers narrow what each one sees and may do.
const router = express.Router();
router.use(authenticate);

const staff = requireAnyPermission(P.WORK_REPORTS, P.MANAGE_REPORTS);

router.get("/", staff, asyncHandler(reports.getReports));
router.get("/summary", staff, asyncHandler(reports.getSummary));
router.get("/live", requirePermission(P.VIEW_CONTROL_CENTER), asyncHandler(reports.getLive));
router.get("/assignees", staff, asyncHandler(reports.getAssignees));
router.get("/:id", staff, asyncHandler(reports.getReport));
router.post("/", staff, asyncHandler(reports.createReportAsStaff));
router.post("/:id/updates", staff, asyncHandler(reports.addNote));
router.post("/:id/dispatches", staff, asyncHandler(reports.addDispatch));
router.put("/:id/dispatches/:serviceId", staff, asyncHandler(reports.moveDispatch));
router.put("/:id/dispatches/:serviceId/assign", staff, asyncHandler(reports.assign));
router.post("/:id/escalate", requirePermission(P.WORK_REPORTS), asyncHandler(reports.escalate));
router.put("/:id/review", requirePermission(P.MANAGE_REPORTS), asyncHandler(reports.review));
router.put("/:id/details", staff, asyncHandler(reports.editDetails));

export default router;
