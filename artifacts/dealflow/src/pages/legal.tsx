import { type ReactNode } from 'react';
import { Link } from 'wouter';
import { ArrowLeft } from 'lucide-react';
import { Wordmark } from '@/components/kit';

function LegalLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-[100dvh] bg-background grain">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-4">
          <Link href="/" data-testid="link-home"><Wordmark /></Link>
          <Link href="/" className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground" data-testid="link-back"><ArrowLeft className="size-4" /> Back</Link>
        </div>
      </header>
      <article className="mx-auto max-w-3xl px-5 py-12 rise">
        <div className="eyebrow">Preliminary draft</div>
        <h1 className="font-display mt-2 text-[40px] font-semibold leading-tight">{title}</h1>
        <div className="mt-4 rounded-md border border-primary/25 bg-primary/5 px-4 py-3 text-[13px] text-foreground/80">
          These terms are an early, plain-language draft. They have not been reviewed by a lawyer and do not name a legal entity, because this deployment is operated by whoever set it up. If you rely on DealFlow for real business, ask the operator for their final terms.
        </div>
        <div className="prose prose-neutral mt-8 max-w-none prose-headings:font-display prose-headings:font-semibold prose-p:text-[15px] prose-li:text-[15px]">{children}</div>
      </article>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <LegalLayout title="Privacy notice">
      <h2>What we store</h2>
      <p>Your email address, a hashed password, your workspace name, and the CRM records your team enters: companies, contacts, deals, stages, invitations and an activity log of changes.</p>
      <h2>Why</h2>
      <p>Only to run the product for you: signing you in, showing your team its shared records, and protecting accounts. Data is not sold and is not used for advertising.</p>
      <h2>Where it goes</h2>
      <p>Records are scoped to your workspace and visible only to its members. The interface loads no third-party fonts, analytics or tracking scripts. Email delivery is currently not configured, so no email is sent from this deployment.</p>
      <h2>Demo workspaces</h2>
      <p>The Explore demo action creates a private, isolated workspace filled with sample data. It is not shared with other visitors. Treat demo data as temporary; the operator may remove it.</p>
      <h2>Your controls</h2>
      <ul>
        <li>Export all workspace records as CSV from Settings.</li>
        <li>Delete your account, or as an admin delete the entire workspace, from Settings.</li>
      </ul>
      <h2>Contact</h2>
      <p>Questions about this deployment's data handling should go to the person or organisation that operates it.</p>
    </LegalLayout>
  );
}

export function TermsPage() {
  return (
    <LegalLayout title="Terms of use">
      <h2>Using DealFlow</h2>
      <p>DealFlow is a tool for small sales teams to track companies, contacts and deals. You may use it for lawful business purposes and are responsible for the data you and your teammates enter.</p>
      <h2>Accounts and workspaces</h2>
      <p>Keep your password private. Workspace admins can invite and remove members, change roles, edit pipeline stages, and delete the workspace. Invitations are single-use and expire after seven days.</p>
      <h2>Your data</h2>
      <p>You keep ownership of what you enter. You can export it at any time and delete it from Settings. Deletion is permanent.</p>
      <h2>No warranty</h2>
      <p>The service is provided as is, while it is still being developed. Availability, backups and features may change. Do not use it as your only copy of information you cannot afford to lose.</p>
      <h2>Changes</h2>
      <p>These preliminary terms will be replaced by final terms before any commercial launch. Material changes should be communicated by the operator.</p>
    </LegalLayout>
  );
}
