import { Link } from 'wouter';

export default function NotFound() {
  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center text-center rise">
      <div className="num text-[88px] leading-none text-primary/80">404</div>
      <h1 className="font-display mt-4 text-3xl font-semibold">No deal on this page</h1>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">The address does not match anything in DealFlow. It may have moved, or the record was deleted.</p>
      <Link href="/" className="mt-6 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground press" data-testid="link-home">Back to overview</Link>
    </div>
  );
}
