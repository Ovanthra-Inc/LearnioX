'use client';

import React, { useEffect, useRef, useState, Suspense } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { Loader2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';

function CallbackContent() {
  const params = useParams();
  const provider = String(params?.provider || 'google').toLowerCase();
  const router = useRouter();
  const searchParams = useSearchParams();

  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const error = searchParams.get('error');

  const { loginWithCode } = useAuth();
  const [errorMessage, setErrorMessage] = useState('');
  const processedCodeRef = useRef<string | null>(null);

  useEffect(() => {
    if (provider !== 'google') {
      setErrorMessage(`Unsupported OAuth provider: ${provider}`);
      return;
    }

    if (error) {
      setErrorMessage(`Authentication failed: ${error}`);
      toast.error(`Authentication failed: ${error}`);
      return;
    }

    if (!code) {
      setErrorMessage('No authorization code found in callback URL.');
      return;
    }

    if (processedCodeRef.current === code) {
      return;
    }
    processedCodeRef.current = code;

    async function processCallback() {
      let codeVerifier: string | undefined;
      try {
        codeVerifier = window.sessionStorage.getItem('learniox_pkce_verifier') || undefined;
        window.sessionStorage.removeItem('learniox_pkce_verifier');
      } catch {
        // Ignore storage access errors
      }
      try {
        await loginWithCode({
          code: code as string,
          state: state || undefined,
          codeVerifier,
        });
        toast.success('Successfully authenticated!');
        let redirectTarget = '/dashboard';
        try {
          const savedRedirect = window.sessionStorage.getItem('learniox_auth_redirect');
          window.sessionStorage.removeItem('learniox_auth_redirect');
          if (savedRedirect?.startsWith('/') && !savedRedirect.startsWith('//')) {
            redirectTarget = savedRedirect;
          }
        } catch {
          // Fall back to dashboard if session storage is unavailable.
        }
        router.replace(redirectTarget);
      } catch (err: any) {
        const msg =
          err?.message ||
          err?.detail ||
          err?.response?.data?.message ||
          'Failed to authenticate with server';
        setErrorMessage(msg);
        toast.error(msg);
      }
    }

    processCallback();
  }, [provider, code, state, error, loginWithCode, router]);

  if (errorMessage) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center p-6 text-center bg-background">
        <div className="w-full max-w-xs space-y-4">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertCircle className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-bold font-sans text-foreground">Authentication Error</h1>
            <p className="text-xs text-muted-foreground leading-relaxed">{errorMessage}</p>
          </div>
          <button
            type="button"
            onClick={() => router.replace('/login')}
            className="w-full rounded-md bg-primary py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors cursor-pointer"
          >
            Back to Sign In
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-background text-center">
      <div className="flex flex-col items-center gap-3">
        <Loader2 className="h-6 w-6 animate-spin text-foreground" />
        <p className="text-xs font-medium text-muted-foreground tracking-wide">
          Signing you in...
        </p>
      </div>
    </div>
  );
}

export default function OAuthCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh flex-col items-center justify-center bg-background">
          <Loader2 className="h-6 w-6 animate-spin text-foreground" />
        </div>
      }
    >
      <CallbackContent />
    </Suspense>
  );
}
