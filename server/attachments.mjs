// Xử lý file đính kèm tối đa 17 MB:
// - Ảnh (dataUrl cho Vision)
// - PDF (unpdf)
// - PowerPoint .pptx (jszip)
// - Excel .xlsx (exceljs)
// - Audio/Video .wav/.mp3/.m4a/.mp4/.webm... (Groq Whisper whisper-large-v3-turbo)
// - Văn bản / code / CSV / JSON (UTF-8)
import path from 'node:path';
import multer from 'multer';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { extractText } from 'unpdf';
import { readEnv } from './env.mjs';
import { insertLog } from './db.mjs';

export const MAX_FILE_BYTES = 17 * 1024 * 1024; // 17 MB giống Arena.ai
const MAX_TEXT_CHARS = 120_000;

const IMAGE_EXTS = new Set(['.png', '.pjp', '.jfif', '.jpe', '.pjpeg', '.jpeg', '.jpg', '.webp', '.gif']);
const MEDIA_EXTS = new Set(['.wav', '.mp3', '.m4a', '.ogg', '.flac', '.webm', '.mp4', '.mpeg', '.mpga', '.aac']);
const TEXT_EXTS = new Set([
  '.txt', '.md', '.csv', '.tsv', '.json', '.xml', '.html', '.htm', '.yaml', '.yml',
  '.js', '.mjs', '.ts', '.tsx', '.jsx', '.py', '.java', '.c', '.cpp', '.cs', '.go', '.rs', '.sql', '.log', '.env',
]);

export const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 5 },
});

export function clipText(raw) {
  const clean = String(raw || '').replace(/\r\n/g, '\n').trim();
  if (clean.length <= MAX_TEXT_CHARS) return { text: clean, truncated: false };
  return {
    text: `${clean.slice(0, MAX_TEXT_CHARS)}\n\n[...Đã cắt bớt do vượt quá ${MAX_TEXT_CHARS.toLocaleString('vi-VN')} ký tự]`,
    truncated: true,
  };
}

function decodeXml(s) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function extractPptxXmlText(xml) {
  const paras = [];
  for (const p of xml.match(/<a:p\b[\s\S]*?<\/a:p>/g) || []) {
    const runs = [...p.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)].map((m) => decodeXml(m[1]));
    const line = runs.join('').trim();
    if (line) paras.push(line);
  }
  return paras.join('\n');
}

async function parsePptx(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const slideNames = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/i.test(n))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));

  const slides = [];
  for (const name of slideNames) {
    const idx = name.match(/\d+/)[0];
    const xml = await zip.files[name].async('string');
    const body = extractPptxXmlText(xml);
    let noteText = '';
    const noteFile = zip.files[`ppt/notesSlides/notesSlide${idx}.xml`];
    if (noteFile) noteText = extractPptxXmlText(await noteFile.async('string'));
    const block = [`--- Slide ${idx} ---`, body || '(Không có chữ)', noteText ? `[Ghi chú]: ${noteText}` : '']
      .filter(Boolean)
      .join('\n');
    slides.push(block);
  }
  return { pages: slideNames.length, text: slides.join('\n\n') };
}

async function transcribeWithGroq(buffer, filename, mime) {
  const key = String(readEnv().GROQ_API_KEY || '').trim();
  if (!key) throw new Error('Cần cấu hình GROQ_API_KEY trong .env để chuyển giọng nói từ file audio/video');

  const start = performance.now();
  const fd = new FormData();
  fd.append('file', new Blob([buffer], { type: mime || 'application/octet-stream' }), filename);
  fd.append('model', 'whisper-large-v3-turbo');
  fd.append('response_format', 'verbose_json');

  const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body: fd,
    signal: AbortSignal.timeout(120_000),
  });
  const latency = Math.round(performance.now() - start);
  const raw = await res.text();
  if (!res.ok) {
    insertLog({
      provider: 'groq', model: 'whisper-large-v3-turbo', status: 'error', http_status: res.status,
      error_message: raw.slice(0, 400), latency_ms: latency, prompt_preview: `[audio] ${filename}`,
    });
    throw new Error(`Groq Whisper HTTP ${res.status}: ${raw.slice(0, 300)}`);
  }
  const j = JSON.parse(raw);
  const text = String(j.text || '').trim();
  insertLog({
    provider: 'groq', model: 'whisper-large-v3-turbo', status: 'success', http_status: res.status,
    completion_tokens: Math.ceil(text.length / 4), tokens_estimated: 1, latency_ms: latency,
    response_chars: text.length, prompt_preview: `[audio] ${filename}`,
  });
  console.log(`Whisper groq/whisper-large-v3-turbo OK | ${latency}ms | ${filename} (${text.length} chars)`);
  const meta = [j.language ? `Ngôn ngữ: ${j.language}` : '', j.duration ? `Thời lượng: ${Math.round(j.duration)}s` : '']
    .filter(Boolean)
    .join(' · ');
  return meta ? `[${meta}]\n\n${text}` : text;
}

export async function parseAttachment(file) {
  const name = Buffer.from(file.originalname || 'file', 'latin1').toString('utf8');
  const ext = path.extname(name).toLowerCase();
  const mime = file.mimetype || 'application/octet-stream';
  const size = file.size || file.buffer.length;

  // 1. Ảnh → base64 dataUrl cho model Vision
  if (mime.startsWith('image/') || IMAGE_EXTS.has(ext)) {
    const imgMime = mime.startsWith('image/') ? mime : `image/${ext.slice(1) === 'jpg' ? 'jpeg' : ext.slice(1)}`;
    const dataUrl = `data:${imgMime};base64,${file.buffer.toString('base64')}`;
    return { kind: 'image', name, mime: imgMime, size, dataUrl };
  }

  // 2. PDF → trích xuất text bằng unpdf
  if (mime === 'application/pdf' || ext === '.pdf') {
    const { text, totalPages } = await extractText(new Uint8Array(file.buffer), { mergePages: true });
    const clipped = clipText(text);
    return {
      kind: 'text', name, mime: 'application/pdf', size, pages: totalPages || undefined,
      text: clipped.text || '[File PDF không có lớp văn bản (có thể là PDF dạng ảnh scan)]',
      truncated: clipped.truncated,
    };
  }

  // 3. PowerPoint (.pptx) → trích text từng slide + ghi chú
  if (ext === '.pptx' || mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation') {
    const { pages, text } = await parsePptx(file.buffer);
    const clipped = clipText(text);
    return {
      kind: 'text', name, mime, size, pages,
      text: clipped.text || '[File PowerPoint không có văn bản]',
      truncated: clipped.truncated,
    };
  }

  // 4. Audio / Video (.wav, .mp3, .mp4, .webm...) → Groq Whisper
  if (mime.startsWith('audio/') || mime.startsWith('video/') || MEDIA_EXTS.has(ext)) {
    const transcript = await transcribeWithGroq(file.buffer, name, mime);
    const clipped = clipText(transcript);
    return {
      kind: 'text', name, mime, size,
      text: clipped.text || '[Không nhận diện được lời thoại trong file audio/video]',
      truncated: clipped.truncated,
    };
  }

  // 5. Excel (.xlsx) → trích từng sheet bằng ExcelJS
  if (ext === '.xlsx' || mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(file.buffer);
    const parts = [];
    wb.eachSheet((ws) => {
      const rows = [];
      ws.eachRow((row) => {
        const vals = (row.values || []).slice(1).map((v) => (v && typeof v === 'object' && 'result' in v ? v.result : v ?? ''));
        rows.push(vals.join('\t'));
      });
      parts.push(`### Sheet: ${ws.name}\n${rows.join('\n')}`);
    });
    const clipped = clipText(parts.join('\n\n'));
    return { kind: 'text', name, mime, size, text: clipped.text, truncated: clipped.truncated };
  }

  // 6. Văn bản / code / CSV / JSON
  if (mime.startsWith('text/') || TEXT_EXTS.has(ext) || mime === 'application/json') {
    const clipped = clipText(file.buffer.toString('utf8'));
    return { kind: 'text', name, mime, size, text: clipped.text, truncated: clipped.truncated };
  }

  throw new Error(`Định dạng chưa hỗ trợ: ${name} (${mime})`);
}
