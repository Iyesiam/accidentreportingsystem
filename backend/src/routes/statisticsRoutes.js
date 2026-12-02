import express from "express";
import * as statistics from "../controllers/statisticsController.js";
import { authenticate, requirePermission } from "../middleware/authMiddleware.js";
import { P } from "../config/permissions.js";
import { asyncHandler } from "../utils/http.js";

// Mounted at /admin/statistics: the dashboards, hotspots and exports (admins).
const router = express.Router();
router.use(authenticate);

const view = requirePermission(P.VIEW_STATISTICS);
router.get("/", view, asyncHandler(statistics.getStatistics));
router.get("/export.xlsx", view, asyncHandler(statistics.exportExcel));
router.get("/export.pdf", view, asyncHandler(statistics.exportPdf));

export default router;
