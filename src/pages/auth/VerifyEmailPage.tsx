import React, { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Mail, CheckCircle2, AlertCircle, RefreshCw, ArrowLeft } from 'lucide-react';
import { AuthService, AuthApiError } from '../../services/authService';
import { AuthFlowLogo } from '../../components/common/Logo';

export const VerifyEmailPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const token = searchParams.get('token')?.trim() || '';
  const state = (location.state as { email?: string; message?: string } | null) || null;

  const [email, setEmail] = useState(state?.email || '');
  const [verifying, setVerifying] = useState(Boolean(token));
  const [verifiedMessage, setVerifiedMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(state?.message || null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (!token) return;
    let active = true;
    setVerifying(true);
    setErrorMessage(null);
    AuthService.verifyEmail(token)
      .then(res => {
        if (!active) return;
        setVerifiedMessage(res.message || 'Email address verified successfully. You can now sign in.');
      })
      .catch((err: unknown) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Invalid or expired email verification link.';
        setErrorMessage(msg);
      })
      .finally(() => {
        if (active) setVerifying(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown(prev => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);
    if (!email.trim()) {
      setErrorMessage('Please enter your email address.');
      return;
    }
    setResending(true);
    try {
      const res = await AuthService.resendEmailVerification(email.trim());
      setInfoMessage(res.message);
      setCooldown(res.retryAfterSeconds || 60);
    } catch (err: unknown) {
      const apiErr = err as AuthApiError;
      if (apiErr?.retryAfterSeconds) {
        setCooldown(apiErr.retryAfterSeconds);
      }
      setErrorMessage(apiErr?.message || 'Unable to resend verification email.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex justify-center mb-6">
          <AuthFlowLogo size="lg" showWordmark={true} />
        </div>
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Email Verification</h1>
        </div>
        <div className="bg-white py-8 px-6 sm:px-10 rounded-2xl border border-slate-200 shadow-xl space-y-5">
          {verifying ? (
            <div className="py-6 flex flex-col items-center gap-3 text-xs text-slate-600">
              <div className="w-6 h-6 border-2 border-teal-600/30 border-t-teal-600 rounded-full animate-spin" />
              <span>Verifying your email address...</span>
            </div>
          ) : verifiedMessage ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span className="font-medium">{verifiedMessage}</span>
              </div>
              <Link
                to="/login"
                className="w-full flex items-center justify-center py-3 px-4 rounded-xl text-xs font-semibold text-white bg-teal-600 hover:bg-teal-500 transition-colors"
              >
                Continue to Sign In
              </Link>
            </div>
          ) : (
            <>
              {infoMessage && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span className="font-medium">{infoMessage}</span>
                </div>
              )}
              {errorMessage && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span className="font-medium">{errorMessage}</span>
                </div>
              )}
              <form onSubmit={handleResend} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      placeholder="name@domain.com"
                      className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={resending || cooldown > 0}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-semibold text-white bg-teal-600 hover:bg-teal-500 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${resending ? 'animate-spin' : ''}`} />
                  <span>
                    {cooldown > 0 ? `Resend in ${cooldown}s` : resending ? 'Sending...' : 'Send Verification Email'}
                  </span>
                </button>
              </form>
            </>
          )}

          <div className="pt-4 border-t border-slate-100 text-center">
            <Link to="/login" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Sign In</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
