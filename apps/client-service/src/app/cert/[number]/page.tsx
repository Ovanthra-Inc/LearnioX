'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { apiClient, ApiResponse } from '@/lib/api';
import { BrandLogo } from '@/components/layout/brand-logo';
import { NavUser } from '@/components/nav-user';

type Verification = {
  valid: boolean;
  course_title: string;
  recipient_name: string;
  institution_name: string;
  issued_at: string;
};

export default function CertificatePage() {
  const { number } = useParams<{ number: string }>();
  const result = useQuery({
    queryKey: ['public-certificate', number],
    queryFn: async () => (await apiClient.get<unknown, ApiResponse<Verification>>(
      '/certificates/verify/' + encodeURIComponent(number)
    )).data,
    retry: false,
  });
  const cert = result.data;
  return (
    <div className="min-h-svh flex flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border/80 bg-background/85 px-4 sm:px-6 backdrop-blur-md">
        <Link href="/" className="group flex items-center">
          <BrandLogo size="sm" />
        </Link>
        <NavUser />
      </header>
      <div className="flex-1 px-4 sm:px-6 py-10 sm:py-16">
        <main className="mx-auto max-w-xl space-y-5 rounded-xl border border-border/80 bg-card p-6 sm:p-8 shadow-sm">
          <h1 className="text-2xl font-bold tracking-tight">Certificate verification</h1>
          {result.isLoading ? <p role="status" className="text-sm text-muted-foreground">Checking certificate…</p> :
            !cert?.valid ? <p role="alert" className="text-sm text-destructive">Unable to verify this certificate.</p> :
            <>
              <p className="text-sm font-medium text-primary">Verified by {cert.institution_name}</p>
              <p className="text-sm text-foreground"><strong>{cert.recipient_name}</strong> completed {cert.course_title}.</p>
              <p className="text-xs text-muted-foreground">Issued {new Date(cert.issued_at).toLocaleDateString()}</p>
              <p className="break-all font-mono text-xs text-muted-foreground rounded-lg bg-muted/60 px-3 py-2 border border-border/60">{number}</p>
            </>}
        </main>
      </div>
    </div>
  );
}
