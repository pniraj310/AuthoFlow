import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Mail,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  RefreshCw,
  ArrowLeft
} from 'lucide-react';
import { AuthService, AuthApiError } from '../../services/authService';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { AuthFlowLogo } from '../../components/common/Logo';
import { GoogleSignInButton } from '../../components/auth/GoogleSignInButton';
import { AuthConfigResponse } from '../../types';

export const OtpLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { authenticateSession } = useAuthFlow();

  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');

  const [step, setStep] = useState<'REQUEST' | 'VERIFY'>('REQUEST');
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [authConfig, setAuthConfig] = useState<AuthConfigResponse | null>(null);

  useEffect(() => {
    let active = true;
    AuthService.getAuthConfig().then(cfg => {
      if (!active) return;
      setAuthConfig(cfg);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown(prev => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const trimmedEmail = email.trim();

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMessage(null);
    setErrorCode(null);
    setInfoMessage(null);

    if (!trimmedEmail) {
      setErrorMessage('Please enter your registered email address.');
      return;
    }

    setLoading(true);
    try {
      const res = await AuthService.sendOtp({
        channel: 'EMAIL',
        identifier: trimmedEmail
      });
      setStep('VERIFY');
      setCooldown(res.resendCooldownSeconds || 60);
      setInfoMessage(res.message);
      setOtpCode('');
    } catch (err: any) {
      const apiErr = err as AuthApiError;
      if (apiErr?.retryAfterSeconds) {
        setCooldown(apiErr.retryAfterSeconds);
      }
      setErrorCode(apiErr?.code || null);
      setErrorMessage(err?.message || 'Unable to send OTP verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!/^\d{6}$/.test(otpCode.trim())) {
      setErrorMessage('Please enter the 6-digit verification code.');
      return;
    }

    setLoading(true);
    try {
      const authResult = await AuthService.verifyOtp({
        channel: 'EMAIL',
        identifier: trimmedEmail,
        code: otpCode.trim()
      });
      authenticateSession(authResult.token, authResult.user, authResult.role);
      navigate(authResult.redirectUrl, { replace: true });
    } catch (err: any) {
      setErrorMessage(err?.message || 'Invalid or expired OTP code.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleCredential = useCallback(async (credential: string) => {
    setErrorMessage(null);
    setInfoMessage(null);
    setLoading(true);
    try {
      const authResult = await AuthService.authenticateWithGoogle({
        credential,
        mode: 'login'
      });
      authenticateSession(authResult.token, authResult.user, authResult.role);
      navigate(authResult.redirectUrl, { replace: true });
    } catch (err: any) {
      setErrorMessage(err?.message || 'Google authentication failed.');
    } finally {
      setLoading(false);
    }
  }, [authenticateSession, navigate]);

  const handleGoogleError = useCallback((msg: string) => {
    setErrorMessage(msg || null);
  }, []);

  const smtpUnconfigured = authConfig !== null && !authConfig.smtpConfigured;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex justify-center mb-6">
          <AuthFlowLogo size="lg" showWordmark={true} />
        </div>

        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Sign In with OTP</h1>
          <p className="text-xs text-slate-500 mt-1">
            Single-use 6-digit email verification code valid for 5 minutes
          </p>
        </div>

        <div className="bg-white py-8 px-6 sm:px-10 rounded-2xl border border-slate-200 shadow-xl space-y-5">
          {smtpUnconfigured && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                SMTP email delivery is not configured on the server yet. Sending Email OTP requires valid SMTP credentials.
              </span>
            </div>
          )}

          {infoMessage && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span className="font-medium">{infoMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="font-medium space-y-1">
                <span>{errorMessage}</span>
                {errorCode === 'EMAIL_NOT_VERIFIED' && (
                  <div>
                    <Link
                      to="/verify-email"
                      className="inline-block font-semibold text-teal-700 underline hover:text-teal-900"
                    >
                      Go to email verification &rarr;
                    </Link>
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 'REQUEST' ? (
            <form onSubmit={handleSendOtp} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Verified Email Address
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@organization.com"
                    className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Available for all active, verified accounts. Newly registered?{' '}
                  <Link to="/verify-email" className="font-semibold text-teal-700 hover:underline">
                    Verify your email
                  </Link>{' '}
                  first.
                </p>
              </div>

              <button
                type="submit"
                disabled={loading || cooldown > 0}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl shadow-sm text-xs font-semibold text-white bg-teal-600 hover:bg-teal-500 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {loading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Sending OTP...</span>
                  </>
                ) : cooldown > 0 ? (
                  <span className="tabular-nums">Wait {cooldown}s to resend</span>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    <span>Send 6-Digit Email OTP</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="text-slate-500 block text-[11px]">Verification sent to</span>
                  <span className="font-semibold text-slate-900 font-mono truncate block">
                    {trimmedEmail}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStep('REQUEST');
                    setOtpCode('');
                    setErrorMessage(null);
                  }}
                  className="text-[11px] font-semibold text-teal-700 hover:text-teal-800 shrink-0 cursor-pointer"
                >
                  Change
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  6-Digit Verification Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full py-3 px-4 text-center text-lg font-mono font-bold tracking-[0.4em] tabular-nums rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Expires in 5 minutes · Maximum 5 verification attempts
                </p>
              </div>

              <button
                type="submit"
                disabled={loading || otpCode.length !== 6}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl shadow-sm text-xs font-semibold text-white bg-teal-600 hover:bg-teal-500 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {loading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Verifying Code...</span>
                  </>
                ) : (
                  <>
                    <span>Verify &amp; Sign In</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <div className="flex items-center justify-between pt-1 text-xs">
                <span className="text-slate-500">Didn&apos;t receive a code?</span>
                <button
                  type="button"
                  onClick={() => void handleSendOtp()}
                  disabled={cooldown > 0 || loading}
                  className="inline-flex items-center gap-1.5 font-semibold text-teal-700 hover:text-teal-800 disabled:text-slate-400 cursor-pointer tabular-nums"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}</span>
                </button>
              </div>
            </form>
          )}

          <GoogleSignInButton
            mode="login"
            onCredential={handleGoogleCredential}
            onError={handleGoogleError}
            disabled={loading}
          />

          <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Password Sign In</span>
            </Link>
            <Link to="/register" className="font-semibold text-teal-700 hover:text-teal-800">
              Create Account
            </Link>
          </div>
        </div>

        <div className="mt-6 text-center text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
          <span>HMAC-Hashed Single-Use Email OTP &bull; 5-Attempt Lockout &bull; RBAC Enforced</span>
        </div>
      </div>
    </div>
  );
};
