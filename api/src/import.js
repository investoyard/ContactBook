// Reads an uploaded Excel / CSV list and returns its rows; the app maps columns and imports (nothing is saved here).
import express from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';

export const importRouter = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

importRouter.post('/sheet', (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'File is larger than 5 MB.' : 'Upload failed.' });
    next();
  });
}, (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file.' });
  const name = (req.file.originalname || '').toLowerCase();
  if (!/\.(xlsx|xls|csv)$/.test(name)) return res.status(400).json({ error: 'Choose an Excel (.xlsx, .xls) or .csv file.' });
  let wb;
  try {
    wb = XLSX.read(req.file.buffer, { type: 'buffer', cellDates: true, codepage: 65001 });
  } catch {
    return res.status(400).json({ error: 'Could not read this file.' });
  }
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) return res.status(400).json({ error: 'The file has no sheets.' });
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, dateNF: 'yyyy-mm-dd', defval: '' })
    .map((r) => r.map((c) => String(c ?? '').trim()))
    .filter((r) => r.some(Boolean));
  if (rows.length < 2) return res.status(400).json({ error: 'The first sheet needs a header row and at least one contact.' });
  res.json({ headers: rows[0].slice(0, 40), rows: rows.slice(1, 2001).map((r) => r.slice(0, 40)), total: rows.length - 1 });
});
