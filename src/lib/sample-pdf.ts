/**
 * Lightweight, zero-dependency valid PDF 1.4 generator for educational sample worksheets.
 * Uses standard Helvetica / Helvetica-Bold Type1 fonts with WinAnsi-safe ASCII text.
 */

function escapePdfText(input: string): string {
  const sanitized = input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u0394/g, 'Delta ')
    .replace(/[^\x20-\x7E]/g, ' ');
  return sanitized
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLine(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export interface PdfSection {
  heading: string;
  paragraphs: string[];
}

export function buildEducationalPdfBuffer(params: {
  subject: string;
  title: string;
  subtitle: string;
  sections: PdfSection[];
  footer?: string;
}): Buffer {
  const commands: string[] = [];
  let y = 780;
  const left = 54;
  const pageBottom = 56;

  // Header accent bar
  commands.push('0.01 0.52 0.78 rg');
  commands.push('54 794 487 4 re f');

  // Subject tag
  commands.push('BT /F2 10 Tf 0.01 0.52 0.78 rg');
  commands.push(`1 0 0 1 ${left} ${y} Tm (${escapePdfText(params.subject.toUpperCase())}) Tj ET`);
  y -= 22;

  // Title
  for (const line of wrapLine(params.title, 54)) {
    commands.push('BT /F2 16 Tf 0.06 0.09 0.16 rg');
    commands.push(`1 0 0 1 ${left} ${y} Tm (${escapePdfText(line)}) Tj ET`);
    y -= 20;
  }

  // Subtitle
  for (const line of wrapLine(params.subtitle, 82)) {
    commands.push('BT /F1 10 Tf 0.35 0.42 0.50 rg');
    commands.push(`1 0 0 1 ${left} ${y} Tm (${escapePdfText(line)}) Tj ET`);
    y -= 14;
  }

  // Divider line
  y -= 4;
  commands.push('0.82 0.88 0.94 RG 0.8 w');
  commands.push(`${left} ${y} m 541 ${y} l S`);
  y -= 20;

  // Sections
  for (const sec of params.sections) {
    if (y < pageBottom + 36) break;
    commands.push('BT /F2 11.5 Tf 0.06 0.12 0.24 rg');
    commands.push(`1 0 0 1 ${left} ${y} Tm (${escapePdfText(sec.heading)}) Tj ET`);
    y -= 16;

    for (const para of sec.paragraphs) {
      const lines = wrapLine(para, 84);
      for (const line of lines) {
        if (y < pageBottom + 18) break;
        commands.push('BT /F1 10.5 Tf 0.16 0.20 0.27 rg');
        commands.push(`1 0 0 1 ${left} ${y} Tm (${escapePdfText(line)}) Tj ET`);
        y -= 14.5;
      }
      y -= 4;
    }
    y -= 6;
  }

  // Footer
  const footerText =
    params.footer || 'Tugas Akademikku - Lembar Materi & Latihan Demonstrasi Pendidikan';
  commands.push('0.86 0.90 0.95 RG 0.6 w');
  commands.push(`${left} 42 m 541 42 l S`);
  commands.push('BT /F1 8.5 Tf 0.42 0.48 0.56 rg');
  commands.push(`1 0 0 1 ${left} 29 Tm (${escapePdfText(footerText)}) Tj ET`);

  const contentStream = commands.join('\n');
  const contentLen = Buffer.byteLength(contentStream, 'utf8');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${contentLen} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}
