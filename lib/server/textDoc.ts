/*
 * Plain, formal documents (cover letters, research and teaching statements) as text-based A4 PDF and Word files.
 * Blocks: title, heading, paragraph, bullet, a right-aligned line (date) and blank space.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { cleanFor } from './resumePdf';
import { zip } from './docx';

export type Block = { k: 'title' | 'heading' | 'p' | 'bullet' | 'right' | 'gap'; t?: string; bold?: boolean };

const A4 = { w: 595.28, h: 841.89 };
const M = { x: 62, top: 60, bottom: 60 };

export async function blocksPdf(blocks: Block[], meta: { title: string; author: string }): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.TimesRoman);
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const clean = cleanFor(regular);
  doc.setTitle(clean(meta.title)); doc.setAuthor(clean(meta.author)); doc.setCreator('AcadeXMatch'); doc.setProducer('AcadeXMatch');
  const ink = rgb(0.07, 0.07, 0.09);
  const width = A4.w - M.x * 2;
  let page = doc.addPage([A4.w, A4.h]);
  let y = A4.h - M.top;
  const need = (h: number) => { if (y - h < M.bottom) { page = doc.addPage([A4.w, A4.h]); y = A4.h - M.top; } };
  const wrap = (text: string, font: PDFFont, size: number, max: number) => {
    const out: string[] = [];
    for (const para of clean(text).split('\n')) {
      let line = '';
      for (const w of para.split(/\s+/).filter(Boolean)) {
        const t = line ? `${line} ${w}` : w;
        if (font.widthOfTextAtSize(t, size) > max && line) { out.push(line); line = w; } else line = t;
      }
      out.push(line);
    }
    return out;
  };
  const draw = (text: string, o: { font?: PDFFont; size?: number; indent?: number; right?: boolean; after?: number; bullet?: boolean }) => {
    const font = o.font || regular, size = o.size || 11.5, lh = size * 1.38, indent = o.indent || 0;
    const lines = wrap(text, font, size, width - indent);
    lines.forEach((l, i) => {
      need(lh);
      const x = o.right ? A4.w - M.x - font.widthOfTextAtSize(l, size) : M.x + indent;
      if (o.bullet && i === 0) page.drawText('•', { x: M.x + indent - 11, y: y - size, size, font: regular, color: ink });
      page.drawText(l, { x, y: y - size, size, font, color: ink });
      y -= lh;
    });
    y -= o.after ?? 6;
  };
  for (const b of blocks) {
    if (b.k === 'gap') { y -= 10; continue; }
    if (b.k === 'title') draw(b.t || '', { font: bold, size: 16, after: 10 });
    else if (b.k === 'heading') { y -= 4; draw(b.t || '', { font: bold, size: 12.5, after: 4 }); }
    else if (b.k === 'right') draw(b.t || '', { right: true, after: 8 });
    else if (b.k === 'bullet') draw(b.t || '', { indent: 16, bullet: true, after: 3 });
    else draw(b.t || '', { font: b.bold ? bold : regular, after: 8 });
  }
  return doc.save();
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

export function blocksDocx(blocks: Block[], meta: { title: string; author: string }): Buffer {
  const run = (t: string, b = false) => t.split('\n').map((line, i) => `${i ? '<w:r><w:br/></w:r>' : ''}<w:r>${b ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${esc(line)}</w:t></w:r>`).join('');
  const p = (inner: string, style?: string, extra = '') => `<w:p>${style || extra ? `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${extra}</w:pPr>` : ''}${inner}</w:p>`;
  const body = blocks.map(b => {
    if (b.k === 'gap') return p('');
    if (b.k === 'title') return p(run(b.t || ''), 'Title');
    if (b.k === 'heading') return p(run(b.t || ''), 'Heading1');
    if (b.k === 'right') return p(run(b.t || ''), undefined, '<w:jc w:val="right"/>');
    if (b.k === 'bullet') return p(run(b.t || ''), 'ListBullet');
    return p(run(b.t || '', b.bold), undefined, '<w:jc w:val="both"/>');
  }).join('');
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1247" w:right="1247" w:bottom="1247" w:left="1247" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="60"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="25"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/><w:basedOn w:val="Normal"/><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:ind w:left="360" w:hanging="240"/></w:pPr></w:style></w:styles>`;
  const numbering = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="240"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;
  const files: [string, string][] = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
    ['word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>`],
    ['docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(meta.title)}</dc:title><dc:creator>${esc(meta.author)}</dc:creator></cp:coreProperties>`],
    ['word/document.xml', document], ['word/styles.xml', styles], ['word/numbering.xml', numbering],
  ];
  return zip(files.map(([name, data]) => ({ name, data: Buffer.from(data, 'utf8') })));
}

export const fileSafe = (s: string) => s.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60) || 'document';
