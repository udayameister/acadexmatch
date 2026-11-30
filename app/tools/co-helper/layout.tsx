import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Course Outcome (CO) Writer and Question Paper Bloom’s Checker — Free',
  description: 'Write course outcomes with the right Bloom’s taxonomy verbs from your syllabus units, then check a question paper’s Bloom’s level spread and CO coverage. Links to the CO–PO attainment calculator for NBA / NAAC.',
  alternates: { canonical: '/tools/co-helper' },
  openGraph: { url: '/tools/co-helper' },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
