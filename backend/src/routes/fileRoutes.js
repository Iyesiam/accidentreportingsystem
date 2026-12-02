import express from "express";
import multer from "multer";
import rateLimit from "express-rate-limit";
import { env } from "../config/env.js";
import { identifyIfSignedIn } from "../middleware/authMiddleware.js";
import { findAttachment, maxUploadBytes, storeUpload } from "../services/attachments.js";
import { openFile } from "../storage/files.js";
import { HttpError, asyncHandler } from "../utils/http.js";

// Mounted at /files. Uploading is open to guests too (anyone can report
// without an account), one file per request so the page can show each file's
// progress. A file is read by its 32-character address, like a report's
// private link. Videos are served in parts (HTTP ranges): phones need that to play them.
const router = express.Router();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxUploadBytes(), files: 1, fields: 2, fieldSize: 200 } }).single("file");
const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: env.uploadRateLimit,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many files from your connection. Try again in an hour." },
});

// POST /files (multipart, field "file") → { id, name, size, mimeType, isImage, url, claimToken }
router.post(
  "/",
  uploadLimiter,
  identifyIfSignedIn,
  upload,
  asyncHandler(async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Choose a file to upload (field "file")');
    res.status(201).json({ file: await storeUpload(req.file, req.user?.id) });
  }),
);

// GET /files/:key — images and videos open in the page; anything else downloads
router.get(
  "/:key",
  asyncHandler(async (req, res) => {
    const file = await findAttachment(req.params.key);
    if (!file) throw new HttpError(404, "File not found");
    const size = Number(file.sizeBytes);
    const name = encodeURIComponent(file.originalName);
    const inline = (!!file.isImage || !!file.isVideo) && req.query.download !== "1";

    // "bytes=start-end": one part of the file (a video player asking for the next piece)
    let range;
    const asked = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
    if (asked && (asked[1] || asked[2])) {
      const start = asked[1] ? Number(asked[1]) : Math.max(size - Number(asked[2]), 0);
      const end = asked[1] && asked[2] ? Math.min(Number(asked[2]), size - 1) : size - 1;
      if (start > end || start >= size) {
        res.setHeader("Content-Range", `bytes */${size}`);
        return res.status(416).end();
      }
      range = { start, end };
    }

    const stream = await openFile(file.storageFile, range);
    if (!stream) throw new HttpError(404, "File not found");
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Content-Disposition", `${inline ? "inline" : "attachment"}; filename*=UTF-8''${name}`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    // never run as a page, whatever the file says it is
    res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox");
    res.setHeader("Cache-Control", "private, max-age=86400");
    if (range) {
      res.status(206);
      res.setHeader("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
      res.setHeader("Content-Length", range.end - range.start + 1);
    } else res.setHeader("Content-Length", size);
    stream.on("error", () => res.destroy());
    stream.pipe(res);
  }),
);

export default router;
