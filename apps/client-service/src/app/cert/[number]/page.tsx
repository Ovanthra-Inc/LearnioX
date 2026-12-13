'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { apiClient, ApiResponse } from '@/lib/api';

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
    <main className="mx-auto mt-12 max-w-xl space-y-5 rounded-2xl border p-8">
      <h1 className="text-2xl font-bold">Certificate verification</h1>
      {result.isLoading ? <p role="status">Checking certificate…</p> :
        !cert?.valid ? <p role="alert">Unable to verify this certificate.</p> :
        <>
          <p className="text-sm font-medium text-primary">Verified by {cert.institution_name}</p>
          <p><strong>{cert.recipient_name}</strong> completed {cert.course_title}.</p>
          <p>Issued {new Date(cert.issued_at).toLocaleDateString()}</p>
          <p className="break-all font-mono text-sm">{number}</p>
        </>}
    </main>
  );
}
