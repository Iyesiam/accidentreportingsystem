import express from "express";
import rateLimit from "express-rate-limit";
import * as reports from "../controllers/publicReportsController.js";
import { env } from "../config/env.js";
import { identifyIfSignedIn } from "../middleware/authMiddleware.js";
import { asyncHandler } from "../utils/http.js";

// Mounted at /public: reporting an accident, with or without an account. The
// private link's key opens one report. Rate limits per IP address keep robots
// and floods out.
const router = express.Router();

const limiter = (limit, what) =>
  rateLimit({
    windowMs: 60 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: `Too many ${what} from your connection. Try again in an hour, or call the emergency number.` },
  });
// New reports and link lookups: the ones worth guessing or spamming
const reportLimiter = limiter(env.reportRateLimit, "reports or lookups");
// Messages on an existing report
const conversationLimiter = limiter(env.conversationRateLimit, "messages");

router.get("/types", asyncHandler(reports.types));
// someone signed in has the report in their account too
router.post("/reports", reportLimiter, identifyIfSignedIn, asyncHandler(reports.create));
router.post("/reports/find", reportLimiter, asyncHandler(reports.find));
router.get("/reports/:key", asyncHandler(reports.show));
router.post("/reports/:key/messages", conversationLimiter, asyncHandler(reports.message));

export default router;
