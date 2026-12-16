import { Link } from 'wouter';
import { Users, Mail, Phone } from 'lucide-react';
import { PageHeader, Monogram } from '@/components/kit';
import { RecordList } from '@/components/record-list';

export default function ContactsPage() {
  return (
    <RecordList
      kind="contacts"
      noun="contact"
      emptyIcon={<Users />}
      emptyBody="People are who you actually sell to. Add the buyer, the champion, and whoever signs."
      header={(actions) => <PageHeader eyebrow="Directory" title="Contacts" sub="The people behind every deal.">{actions}</PageHeader>}
      columns={[
        {
          key: 'name', label: 'Name', render: (r) => (
            <div className="flex items-center gap-2.5">
              <Monogram name={r.name} className="size-7" />
              <div className="min-w-0">
                <div className="font-medium" data-testid={`text-contact-name-${r.id}`}>{r.name}</div>
                {r.jobTitle && <div className="text-[12px] text-muted-foreground">{r.jobTitle}</div>}
              </div>
            </div>
          ),
        },
        {
          key: 'company', label: 'Company', className: 'hidden md:table-cell', render: (r) => r.companyId ? (
            <Link href={`/companies/${r.companyId}`} className="hover:text-primary" data-testid={`link-contact-company-${r.id}`}>{r.companyName}</Link>
          ) : <span className="text-muted-foreground">--</span>,
        },
        { key: 'email', label: 'Email', className: 'hidden sm:table-cell', render: (r) => r.email ? <a href={`mailto:${r.email}`} className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-primary"><Mail className="size-3.5" />{r.email}</a> : <span className="text-muted-foreground">--</span> },
        { key: 'phone', label: 'Phone', className: 'hidden lg:table-cell', render: (r) => r.phone ? <a href={`tel:${r.phone}`} className="inline-flex items-center gap-1.5 num text-[12.5px] text-muted-foreground hover:text-primary"><Phone className="size-3.5" />{r.phone}</a> : <span className="text-muted-foreground">--</span> },
      ]}
    />
  );
}
