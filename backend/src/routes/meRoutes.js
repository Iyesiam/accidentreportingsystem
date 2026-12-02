import express from "express";
import * as reports from "../controllers/publicReportsController.js";
import { authenticate, requirePermission } from "../middleware/authMiddleware.js";
import { P } from "../config/permissions.js";
import { asyncHandler } from "../utils/http.js";

// Mounted at /me: a signed-in reporter's own reports.
const router = express.Router();
router.use(authenticate);

router.get("/reports", requirePermission(P.SEND_REPORTS), asyncHandler(reports.mine));

export default router;
