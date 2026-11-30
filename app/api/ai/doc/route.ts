import { NextRequest, NextResponse } from 'next/server';
import { currentUserId } from '@/lib/server/auth';
import { getUnit } from '@/lib/server/aiTools';
import { blocksDocx, blocksPdf, fileSafe, type Block } from '@/lib/server/textDoc';
import type { Letter, StDoc } from '@/lib/server/ai/candidate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET ?unit=…&doc=letter|research|teaching&format=pdf|docx — a cover letter or statement as a file. */
export async function GET(req: NextRequest) {
  const userId = await currentUserId(req);
  if (!userId) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  const q = req.nextUrl.searchParams;
  const doc = q.get('doc'), format = q.get('format') === 'docx' ? 'docx' : 'pdf';
  const unit = await getUnit(userId, q.get('unit') || '', doc === 'letter' ? 'cover_letter' : 'statements');
  if (!unit) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  let blocks: Block[] = [], title = '', author = '';
  if (doc === 'letter') {
    const l = unit.data.letter as Letter | undefined;
    if (!l) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
    author = l.signature[0] || '';
    title = `Cover letter - ${String(unit.data.jobTitle || '')}`;
    blocks = [
      { k: 'right', t: `Date: ${l.date}` }, { k: 'p', t: l.recipient.join('\n') },
      { k: 'p', t: `Sub: ${l.subject}`, bold: true }, ...(l.reference ? [{ k: 'p', t: `Ref: ${l.reference}` } as Block] : []),
      { k: 'p', t: l.salutation }, ...l.paragraphs.map(t => ({ k: 'p', t } as Block)),
      { k: 'gap' }, { k: 'p', t: `${l.closing}\n\n\n${l.signature.join('\n')}` },
      ...(l.enclosures.length ? [{ k: 'p', t: 'Enclosures:', bold: true } as Block, ...l.enclosures.map(t => ({ k: 'bullet', t } as Block))] : []),
    ];
  } else if (doc === 'research' || doc === 'teaching') {
    const d = unit.data[doc] as StDoc | undefined;
    if (!d) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
    title = d.title; author = String(q.get('name') || '').slice(0, 80);
    blocks = [{ k: 'title', t: d.title }, ...(author ? [{ k: 'p', t: author } as Block] : []), ...d.sections.flatMap(s => [...(s.heading ? [{ k: 'heading', t: s.heading } as Block] : []), ...s.paragraphs.map(t => ({ k: 'p', t } as Block))])];
  } else return NextResponse.json({ error: 'Unknown document.' }, { status: 400 });
  const name = `${fileSafe(title)}.${format}`;
  const body = format === 'docx' ? blocksDocx(blocks, { title, author }) : Buffer.from(await blocksPdf(blocks, { title, author }));
  return new NextResponse(new Uint8Array(body), { headers: { 'Content-Type': format === 'docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/pdf', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' } });
}
