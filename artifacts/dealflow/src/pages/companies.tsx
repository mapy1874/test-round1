import { Link } from 'wouter';
import { Building2, Globe } from 'lucide-react';
import { PageHeader, Monogram } from '@/components/kit';
import { RecordList } from '@/components/record-list';
import { relTime } from '@/lib/format';

export default function CompaniesPage() {
  return (
    <RecordList
      kind="companies"
      noun="company"
      emptyIcon={<Building2 />}
      emptyBody="Companies anchor everything else. Add the accounts you sell to, then hang people and deals off them."
      header={(actions) => <PageHeader eyebrow="Directory" title="Companies" sub="Every account your team sells to.">{actions}</PageHeader>}
      columns={[
        {
          key: 'name', label: 'Company', render: (r) => (
            <Link href={`/companies/${r.id}`} className="flex items-center gap-2.5 font-medium hover:text-primary" data-testid={`link-company-${r.id}`}>
              <Monogram name={r.name} tone="soft" className="size-7 rounded-md" />{r.name}
            </Link>
          ),
        },
        { key: 'industry', label: 'Industry', className: 'hidden md:table-cell', render: (r) => <span className="text-muted-foreground">{r.industry || '--'}</span> },
        {
          key: 'website', label: 'Website', className: 'hidden lg:table-cell', render: (r) => r.website ? (
            <a href={/^https?:\/\//.test(r.website) ? r.website : `https://${r.website}`} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-primary"><Globe className="size-3.5" />{r.website.replace(/^https?:\/\//, '')}</a>
          ) : <span className="text-muted-foreground">--</span>,
        },
        { key: 'updated', label: 'Updated', className: 'hidden sm:table-cell text-right', render: (r) => <span className="num text-[12px] text-muted-foreground">{relTime(r.updatedAt)}</span> },
      ]}
    />
  );
}
