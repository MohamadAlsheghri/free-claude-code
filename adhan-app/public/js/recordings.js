// Recordings the person adds. They stay in this browser's IndexedDB and are never uploaded.
import { cleanText } from './storage.js';

export const MAX_BYTES = 15 * 1024 * 1024;
export const MAX_RECORDINGS = 8;

/** Identify audio by its first bytes. A file's name and claimed type prove nothing. */
export function sniffAudio(bytes) {
  const ascii = (from, to) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes.length < 12) return null;
  if (ascii(0, 3) === 'ID3') return 'audio/mpeg';
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) {
    return (bytes[1] & 0x06) === 0 ? 'audio/aac' : 'audio/mpeg';
  }
  if (ascii(0, 4) === 'OggS') return 'audio/ogg';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return 'audio/wav';
  if (ascii(4, 8) === 'ftyp' && /^(M4A|M4B|mp4|isom|iso2|dash)/.test(ascii(8, 12))) return 'audio/mp4';
  if (ascii(0, 4) === 'fLaC') return 'audio/flac';
  return null;
}

function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('miqat', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('recordings', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(mode, action) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('recordings', mode);
      const request = action(transaction.objectStore('recordings'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export async function listRecordings() {
  const rows = await withStore('readonly', (store) => store.getAll());
  return rows
    .filter((r) => /^own-[a-f0-9]{12}$/.test(r?.id) && r.data instanceof ArrayBuffer)
    .map(({ id, name }) => ({ id, name: cleanText(name, 60) || 'تسجيل', detail: 'من جهازك', own: true }));
}

export async function readRecording(id) {
  const row = await withStore('readonly', (store) => store.get(id));
  const bytes = row?.data instanceof ArrayBuffer ? new Uint8Array(row.data) : new Uint8Array();
  const type = sniffAudio(bytes);
  if (!type) throw new Error('recording is missing or damaged');
  return new Blob([bytes], { type });
}

export const removeRecording = (id) => withStore('readwrite', (store) => store.delete(id));

/** Seconds of audio, or a rejection when this browser cannot play the file. */
function duration(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const probe = new Audio();
    const finish = (settle, value) => {
      clearTimeout(timer);
      probe.removeAttribute('src');
      URL.revokeObjectURL(url);
      settle(value);
    };
    const timer = setTimeout(() => finish(reject, new Error('timeout')), 15_000);
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => finish(resolve, probe.duration);
    probe.onerror = () => finish(reject, new Error('unplayable'));
    probe.src = url;
  });
}

/** Check and keep a file. Throws an Error whose message can be shown as it is. */
export async function addRecording(file) {
  if (file.size > MAX_BYTES) throw new Error('الملف أكبر من خمسة عشر ميغابايت. اختر ملفاً أصغر.');
  const data = await file.arrayBuffer();
  const type = sniffAudio(new Uint8Array(data, 0, Math.min(16, data.byteLength)));
  if (!type) throw new Error('هذا ليس ملفاً صوتياً. اختر ملف MP3 أو M4A أو WAV أو OGG.');
  const seconds = await duration(new Blob([data], { type })).catch(() => 0);
  if (!(seconds > 0)) throw new Error('لم يستطع المتصفح تشغيل هذا الملف. جرّب ملف MP3.');
  if (seconds > 15 * 60) throw new Error('التسجيل أطول من ربع ساعة. اختر تسجيلاً أقصر.');
  if ((await listRecordings()).length >= MAX_RECORDINGS) {
    throw new Error('لديك ثمانية تسجيلات، وهو الحد الأقصى. احذف واحداً ثم أعد المحاولة.');
  }
  const id = `own-${Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('')}`;
  const name = cleanText(file.name.replace(/\.[^.]*$/, ''), 60) || 'تسجيل';
  try {
    await withStore('readwrite', (store) => store.put({ id, name, data }));
  } catch {
    throw new Error('لا توجد مساحة كافية لحفظ التسجيل على هذا الجهاز.');
  }
  return id;
}
