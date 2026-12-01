import type { Metadata } from 'next';
import Link from 'next/link';
import LegalPage from '@/components/LegalPage';
import { CONTACT_EMAIL } from '@/lib/contact';
import { adsClientConfig } from '@/lib/server/adsense';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'How AcadeXMatch collects, uses and protects personal data, and your rights under the Digital Personal Data Protection Act, 2023.',
  alternates: { canonical: '/privacy' },
  openGraph: { url: '/privacy' },
};

export default async function PrivacyPage() {
  const ads = await adsClientConfig();
  return (
    <LegalPage title="Privacy Policy" updated="1 December 2026">
      <p>This policy explains what personal data AcadeXMatch collects, why, and the choices you have. It follows the principles of the Digital Personal Data Protection Act, 2023 (DPDP Act).</p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Account details</strong>: name, email address, mobile number, role, and for institution staff the institution you work for.</li>
        <li><strong>Sign-in data</strong>: a salted hash of your password (never the password itself); if you use Google or Microsoft, their account id and the email they share (never your Google or Microsoft password); the browser type and network address of sign-ins, used for security alerts.</li>
        <li><strong>Profile and applications</strong>: the qualifications, experience, publications, documents and answers you add, and the applications you make.</li>
        <li><strong>Payments</strong>: payment records from Razorpay (we do not receive or store card numbers).</li>
        <li><strong>Messages</strong>: a record of the emails and SMS codes we send you (without the codes or links themselves).</li>
      </ul>

      <h2>Why we use it</h2>
      <ul>
        <li>To run your account, keep it secure and let you sign in and recover it.</li>
        <li>To match candidates with vacancies and to share your application with the institution you apply to.</li>
        <li>To send the emails you need (confirmations, application and interview updates) and the alerts you choose. News and offers are sent only if you opt in.</li>
        <li>To meet legal obligations and to prevent fraud and abuse.</li>
      </ul>

      <h2>Who receives it</h2>
      <ul>
        <li>The institution you apply to (and its selection committee) sees your application and profile. If you switch on talent search, verified institutions can find your profile.</li>
        <li>Service providers who process data for us: our hosting provider (GoDaddy), our email delivery provider, our SMS provider, Razorpay for payments, and Google or Microsoft if you choose to sign in with them.</li>
        <li>Google, as our advertising provider, on the public pages that show ads (see <a href="#advertising">Advertising</a>). Google receives information from your browser, not your AcadeXMatch account or profile.</li>
        <li>We do not sell personal data.</li>
      </ul>

      <h2>Your choices and rights</h2>
      <ul>
        <li>Change which emails you receive on your <Link href="/account/notifications">notification settings</Link> page. Every optional email has an unsubscribe link. Security emails (for example password changes) are always sent.</li>
        <li>Choose personalised or non-personalised ads with “Ad preferences” at the bottom of any page.</li>
        <li>Access, correct or erase your data, or withdraw consent, from your account or by writing to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. You may also complain to the Data Protection Board of India.</li>
      </ul>

      <h2>Security and retention</h2>
      <p>Data is sent over HTTPS and stored in a managed database. Passwords, one-time codes and reset links are stored only as one-way hashes. We keep account data while your account exists and delete or anonymise it when you ask us to erase it, except where the law requires us to keep records (for example invoices).</p>

      <h2 id="advertising">Advertising</h2>
      <p>{ads.active ? 'Some of our free public pages — blog articles and guides, and where shown job and event listings — carry advertisements served by Google AdSense.' : 'We may show advertisements served by Google AdSense on some free public pages (blog articles and guides, and job and event listings). Advertising is not switched on at present.'} Ads are never shown on sign-in pages, your dashboard, payment pages, the resume builder, AI tools or other interactive tools, and advertisers never receive your profile, applications or documents.</p>
      <ul>
        <li>Third-party vendors, including Google, use cookies and similar technologies to serve ads based on your previous visits to this website or other websites.</li>
        <li>Google’s use of advertising cookies enables it and its partners to serve ads to you based on your visits to our site and/or other sites on the Internet. Read <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">how Google uses information from sites that use its services</a>.</li>
        <li><strong>Personalised and non-personalised ads.</strong> Until you choose “Allow personalised ads”, we ask Google for non-personalised ads only. Non-personalised ads are based on the page you are reading and general location, not on your browsing history, although Google may still use cookies for frequency capping, fraud prevention and reporting. Change your choice at any time with “Ad preferences” at the bottom of any page.</li>
        <li>Visitors in the European Economic Area, the United Kingdom and Switzerland are asked for consent through Google’s certified consent message before ads use cookies or personal data.</li>
        <li>You can opt out of personalised advertising from Google in <a href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer">Google’s Ad Settings</a>, and from other participating vendors at <a href="https://www.aboutads.info/choices/" target="_blank" rel="noopener noreferrer">aboutads.info</a>. Ad blockers do not stop the site from working.</li>
      </ul>

      <h2>Cookies</h2>
      <p>We use one essential cookie to keep you signed in, and a short-lived cookie during Google or Microsoft sign-in. Analytics cookies are used only if analytics is switched on for the site. On pages that show ads, Google sets advertising cookies as described above; your ad choice is remembered in your own browser.</p>

      <h2>Contact</h2>
      <p>Questions or requests: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
    </LegalPage>
  );
}
