import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { env } from "./config/env.js";
import { authRoutes, guardedRouters, healthRoutes, publicRoutes } from "./routes/index.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { auditTrail } from "./middleware/audit.js";
import fileRoutes from "./routes/fileRoutes.js";

const app = express();

// Needed so req.ip (rate limiting, session records) is the visitor, not the proxy
app.set("trust proxy", env.trustProxy);

app.use(helmet());
// Cookies require credentials: true and an explicit origin
app.use(cors({ origin: env.frontendOrigin, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: "100kb" }));

// Public: /health, /public (reporting an accident, with or without an account),
// and GET /auth/setup-status, POST /auth/register, POST /auth/login.
// /me: signed-in reporters, own reports only. /admin: staff; every route names its permission.
app.use("/health", healthRoutes);
app.use("/public", publicRoutes);
// photos and videos sent with reports: uploaded by anyone reporting, read by their address
app.use("/files", fileRoutes);
app.use("/auth", authRoutes);
// every change made through the staff API is written to the audit log
app.use("/admin", auditTrail);
for (const [path, router] of Object.entries(guardedRouters)) app.use(path, router);

app.use(notFound);
app.use(errorHandler);

export default app;
