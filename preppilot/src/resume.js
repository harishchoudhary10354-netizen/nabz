'use strict';
const zlib = require('node:zlib');
const { extractSkills } = require('./catalog');
const { bad } = require('./util');

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
};

function kindOf(filename, buf) {
  const ext = String(filename).toLowerCase().split('.').pop();
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (buf[0] === 0x50 && buf[1] === 0x4b && ext === 'docx') return 'docx';
  if (ext === 'txt' && !buf.includes(0)) return 'txt';
  throw bad('Upload a PDF, DOCX or TXT file');
}

async function pdfText(buf) {
  const { extractText, getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: true });
  return text;
}

// Minimal ZIP reader: finds word/document.xml through the central directory.
function docxText(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw bad('That DOCX file looks damaged');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count && p + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    if (name === 'word/document.xml') {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const raw = buf.subarray(start, start + csize);
      const xml = (method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: 20 * 1024 * 1024 }) : raw).toString('utf8');
      return xml
        .replace(/<w:tab\/>/g, '\t')
        .replace(/<\/w:p>|<w:br\/>/g, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw bad('That file is not a Word document');
}

const HEADINGS = {
  summary: /^(summary|profile|objective|about( me)?|professional summary|career objective)\b/i,
  experience: /^(experience|work experience|employment|internships?|work history|professional experience)\b/i,
  education: /^(education|academics?|qualifications?)\b/i,
  projects: /^(projects?|personal projects|academic projects)\b/i,
  skills: /^(skills|technical skills|core skills|technologies|tools)\b/i,
  certifications: /^(certifications?|courses|achievements|awards)\b/i,
};

function parseSections(text) {
  const lines = text.split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const out = { name: '', email: '', phone: '', summary: '', experience: '', education: '', projects: '', certifications: '' };
  out.email = (text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/) || [''])[0];
  out.phone = (text.match(/(\+?\d[\d\s-]{8,14}\d)/) || [''])[0].trim();
  const first = lines.find(l => !/@|\d{5}/.test(l) && l.length <= 60);
  if (first && first.split(' ').length <= 5) out.name = first;
  let current = null;
  for (const l of lines) {
    const head = Object.entries(HEADINGS).find(([, re]) => re.test(l) && l.length < 40);
    if (head) { current = head[0]; continue; }
    if (current && current !== 'skills' && out[current].length < 1500) out[current] += (out[current] ? '\n' : '') + l;
  }
  return out;
}

// Simple, explainable checks a recruiter would also make.
function review(text, sections) {
  const words = text.split(/\s+/).filter(Boolean).length;
  const numbers = (text.match(/\d+(\.\d+)?\s*(%|x\b|\+|k\b|users|customers|hours|days)/gi) || []).length;
  const checks = [
    { ok: !!sections.email, label: 'Contact email included' },
    { ok: !!(sections.summary), label: 'Has a short summary' },
    { ok: !!(sections.experience || sections.projects), label: 'Lists experience or projects' },
    { ok: !!sections.education, label: 'Lists education' },
    { ok: numbers >= 2, label: 'Shows measurable results (numbers, %)' },
    { ok: words >= 150 && words <= 900, label: 'Length is about right (150–900 words)' },
  ];
  return { words, checks };
}

async function analyse(filename, buf) {
  if (!buf.length) throw bad('The file is empty');
  if (buf.length > MAX_BYTES) throw bad('Resume must be 5 MB or smaller');
  const kind = kindOf(filename, buf);
  let text;
  try {
    text = kind === 'pdf' ? await pdfText(buf) : kind === 'docx' ? docxText(buf) : buf.toString('utf8');
  } catch (e) {
    if (e.status) throw e;
    throw bad('Could not read that file. Try saving it again as PDF or DOCX.');
  }
  text = String(text).replace(/\u0000/g, '').slice(0, 60000);
  if (text.replace(/\s/g, '').length < 30) throw bad('No text found in the file. Scanned image PDFs cannot be read; upload a text-based PDF or DOCX.');
  const sections = parseSections(text);
  return { kind, mime: TYPES[kind], text, skills: extractSkills(text), sections, review: review(text, sections) };
}

module.exports = { analyse, review, MAX_BYTES };
