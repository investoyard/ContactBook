// Card / invitation photo uploads. Files live on the server disk (UPLOAD_DIR/<userId>/<id>.<ext>)
// and are only served to the logged-in owner.
import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { prisma } from './db.js';
import { outAttachment } from './sync.js';

const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || './data/uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS = ['card_front', 'card_back', 'invitation', 'photo'];
const MAX_BYTES = 10 * 1024 * 1024;

// Trust the file's first bytes, not the browser's claimed type.
function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: '.jpg' };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: '.png' };
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return { mime: 'image/webp', ext: '.webp' };
  if (buf.subarray(0, 5).toString('ascii') === '%PDF-') return { mime: 'application/pdf', ext: '.pdf' };
  return null;
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1 } });

export const attachmentsRouter = express.Router();

// POST /api/attachments  (multipart: file + id, kind, contactId?, eventId?, ocrText?, createdAt?)
// Idempotent on `id` so a retry after a dropped connection doesn't duplicate the file.
attachmentsRouter.post('/', (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'File is larger than 10 MB.' : 'Upload failed.' });
    next();
  });
}, async (req, res) => {
  const b = req.body || {};
  if (!UUID.test(b.id || '')) return res.status(400).json({ error: 'Bad id.' });
  if (!req.file) return res.status(400).json({ error: 'No file.' });
  const type = sniff(req.file.buffer);
  if (!type) return res.status(400).json({ error: 'Only JPG, PNG, WEBP or PDF files are allowed.' });

  const existing = await prisma.attachment.findUnique({ where: { id: b.id } });
  if (existing && existing.userId !== req.bookId) return res.status(403).json({ error: 'Not allowed.' });
  if (existing) return res.json({ attachment: outAttachment(existing) });

  const dir = path.join(UPLOAD_DIR, req.bookId);
  fs.mkdirSync(dir, { recursive: true });
  const fileName = `${b.id}${type.ext}`;
  await fs.promises.writeFile(path.join(dir, fileName), req.file.buffer);

  const contactId = UUID.test(b.contactId || '') ? b.contactId : null;
  const eventId = UUID.test(b.eventId || '') ? b.eventId : null;
  const now = new Date();
  const created = new Date(b.createdAt || now);
  const a = await prisma.attachment.create({
    data: {
      id: b.id,
      userId: req.bookId,
      contactId: contactId && (await prisma.contact.count({ where: { id: contactId, userId: req.bookId } })) ? contactId : null,
      eventId: eventId && (await prisma.event.count({ where: { id: eventId, userId: req.bookId } })) ? eventId : null,
      kind: KINDS.includes(b.kind) ? b.kind : 'photo',
      fileName,
      origName: String(b.origName || req.file.originalname || '').slice(0, 200) || null,
      mime: type.mime,
      size: req.file.size,
      ocrText: String(b.ocrText || '').slice(0, 20000) || null,
      createdAt: Number.isNaN(created.getTime()) ? now : created,
      updatedAt: now,
    },
  });
  res.json({ attachment: outAttachment(a) });
});

attachmentsRouter.get('/:id/file', async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).end();
  const a = await prisma.attachment.findFirst({ where: { id: req.params.id, userId: req.bookId, deletedAt: null } });
  if (!a) return res.status(404).end();
  const file = path.join(UPLOAD_DIR, req.bookId, path.basename(a.fileName));
  if (!fs.existsSync(file)) return res.status(404).end();
  res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.type(a.mime).sendFile(file);
});
