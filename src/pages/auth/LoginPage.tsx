import React, { useState, useEffect, useCallback } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  User,
  KeyRound,
  RefreshCw
} from 'lucide-react';
import { AuthService, AuthApiError } from '../../services/authService';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { AuthFlowLogo } from '../../components/common/Logo';
import { GoogleSignInButton } from '../../components/auth/GoogleSignInButton';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { authenticateSession } = useAuthFlow();
  const locState = (location.state as { email?: string; successMessage?: string } | null) || null;

  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [checkingBootstrap, setCheckingBootstrap] = useState(true);

  const [email, setEmail] = useState(locState?.email || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(locState?.successMessage || null);

  // Unverified email inline resend state
  const [unverifiedEmailPrompt, setUnverifiedEmailPrompt] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Initial administrator setup state (shown only when zero active ADMIN accounts exist)
  const [adminFirstName, setAdminFirstName] = useState('');
  const [adminLastName, setAdminLastName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');

  useEffect(() => {
    let mounted = true;
    AuthService.getBootstrapStatus()
      .then(res => {
        if (mounted) setNeedsAdminSetup(Boolean(res.needsAdminSetup));
      })
      .catch(() => {
        if (mounted) setNeedsAdminSetup(false);
      })
      .finally(() => {
        if (mounted) setCheckingBootstrap(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown(prev => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setUnverifiedEmailPrompt(false);

    if (!email.trim()) {
      setErrorMessage('Email address is required.');
      return;
    }
    if (!password) {
      setErrorMessage('Password is required.');
      return;
    }

    setLoading(true);
    try {
      const authResult = await AuthService.login(email.trim(), password);
      authenticateSession(authResult.token, authResult.user, authResult.role);
      navigate(authResult.redirectUrl, { replace: true });
    } catch (err: any) {
      const apiErr = err as AuthApiError;
      if (apiErr?.code === 'EMAIL_NOT_VERIFIED') {
        setUnverifiedEmailPrompt(true);
      }
      setErrorMessage(err?.message || 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!email.trim() || resendCooldown > 0 || resendLoading) return;
    setResendLoading(true);
    setErrorMessage(null);
    try {
      const res = await AuthService.resendEmailVerification(email.trim());
      setResendCooldown(res.retryAfterSeconds || 60);
      setSuccessMessage(res.message);
      setUnverifiedEmailPrompt(false);
    } catch (err: any) {
      const apiErr = err as AuthApiError;
      if (apiErr?.retryAfterSeconds) {
        setResendCooldown(apiErr.retryAfterSeconds);
      }
      setErrorMessage(err?.message || 'Unable to resend verification email.');
    } finally {
      setResendLoading(false);
    }
  };

  const handleGoogleCredential = useCallback(async (credential: string) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setUnverifiedEmailPrompt(false);
    setLoading(true);
    setGoogleLoading(true);
    try {
      const authResult = await AuthService.authenticateWithGoogle({
        credential,
        mode: 'login'
      });
      authenticateSession(authResult.token, authResult.user, authResult.role);
      navigate(authResult.redirectUrl, { replace: true });
    } catch (err: any) {
      setErrorMessage(err?.message || 'Google sign-in could not be completed. Please try again.');
    } finally {
      setLoading(false);
      setGoogleLoading(false);
    }
  }, [authenticateSession, navigate]);

  const handleGoogleError = useCallback((msg: string) => {
    setErrorMessage(msg);
  }, []);

  const handleBootstrapAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (adminPassword !== adminConfirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }
    if (AuthService.checkPasswordStrength(adminPassword).score < 5) {
      setErrorMessage('Password must be at least 8 characters and include uppercase, lowercase, number, and special character.');
      return;
    }

    setLoading(true);
    try {
      const res = await AuthService.bootstrapAdmin({
        firstName: adminFirstName.trim(),
        lastName: adminLastName.trim(),
        email: adminEmail.trim(),
        password: adminPassword,
        confirmPassword: adminConfirmPassword
      });
      setNeedsAdminSetup(false);
      setEmail(adminEmail.trim());
      setSuccessMessage(res.message || 'Initial administrator account created. Please sign in.');
    } catch (err: any) {
      const status = await AuthService.getBootstrapStatus().catch(() => ({ needsAdminSetup: true }));
      if (!status.needsAdminSetup) {
        setNeedsAdminSetup(false);
        setEmail(adminEmail.trim());
        setErrorMessage('An active administrator account is already configured. Please sign in with your administrator credentials.');
      } else {
        setErrorMessage(err.message || 'Unable to configure initial administrator.');
      }
    } finally {
      setLoading(false);
    }
  };

  const adminPwStrength = AuthService.checkPasswordStrength(adminPassword);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex justify-center mb-6">
          <AuthFlowLogo size="lg" showWordmark={true} />
        </div>

        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {needsAdminSetup ? 'Initial Administrator Setup' : 'Sign In'}
          </h1>
        </div>

        <div className="bg-white py-8 px-6 sm:px-10 rounded-2xl border border-slate-200 shadow-xl space-y-5">
          {successMessage && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div className="font-semibold">{successMessage}</div>
            </div>
          )}

          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs space-y-2.5">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="font-medium">{errorMessage}</div>
              </div>
              {unverifiedEmailPrompt && (
                <div className="pl-6 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleResendVerification}
                    disabled={resendLoading || resendCooldown > 0}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${resendLoading ? 'animate-spin' : ''}`} />
                    <span>
                      {resendCooldown > 0
                        ? `Resend in ${resendCooldown}s`
                        : resendLoading
                          ? 'Sending...'
                          : 'Resend Verification Email'}
                    </span>
                  </button>
                  <Link
                    to="/verify-email"
                    state={{ email: email.trim() }}
                    className="text-[11px] font-semibold text-rose-800 underline hover:text-rose-950"
                  >
                    Open verification page
                  </Link>
                </div>
              )}
            </div>
          )}

          {checkingBootstrap ? (
            <div className="py-8 flex flex-col items-center justify-center gap-3 text-xs text-slate-500">
              <div className="w-6 h-6 border-2 border-teal-600/30 border-t-teal-600 rounded-full animate-spin" />
              <span>Checking security configuration...</span>
            </div>
          ) : needsAdminSetup ? (
            <form onSubmit={handleBootstrapAdmin} className="space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-200">
                No active administrator account exists yet. Create the primary system administrator account to unlock user provisioning and governance. This setup locks permanently once completed.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">First Name</label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={adminFirstName}
                      onChange={(e) => setAdminFirstName(e.target.value)}
                      placeholder="First name"
                      className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Last Name</label>
                  <input
                    type="text"
                    required
                    value={adminLastName}
                    onChange={(e) => setAdminLastName(e.target.value)}
                    placeholder="Last name"
                    className="w-full px-3 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Administrator Email</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="authflowai.platform@gmail.com"
                    className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Min. 8 chars with upper, lower, number & symbol"
                    className="w-full pl-9 pr-10 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {adminPassword && (
                  <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                    Complexity requirements met: {adminPwStrength.score}/5
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={adminConfirmPassword}
                    onChange={(e) => setAdminConfirmPassword(e.target.value)}
                    placeholder="Confirm password"
                    className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl shadow-sm text-xs font-semibold text-white bg-teal-600 hover:bg-teal-500 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {loading ? 'Creating Administrator...' : 'Create System Administrator'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <>
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@organization.com"
                      className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700">Password</label>
                    <Link
                      to="/forgot-password"
                      className="text-xs font-semibold text-teal-700 hover:text-teal-800 transition-colors"
                    >
                      Forgot Password?
                    </Link>
                  </div>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-9 pr-10 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl shadow-sm text-xs font-semibold text-white bg-teal-600 hover:bg-teal-500 active:bg-teal-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-teal-500 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Authenticating...</span>
                      </>
                    ) : (
                      <>
                        <span>Sign In</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </form>

              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-slate-200" />
                <span className="shrink mx-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Or
                </span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              <GoogleSignInButton
                mode="login"
                onCredential={handleGoogleCredential}
                onError={handleGoogleError}
                disabled={loading}
                loading={googleLoading}
              />

              <Link
                to="/otp-login"
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition-colors"
              >
                <KeyRound className="w-4 h-4 text-teal-700" />
                <span>Sign In with OTP</span>
              </Link>

              <div className="pt-4 border-t border-slate-100 text-center space-y-1.5">
                <p className="text-xs text-slate-600">
                  Don&apos;t have an account?{' '}
                  <Link
                    to="/register"
                    className="font-semibold text-teal-700 hover:text-teal-800 transition-colors"
                  >
                    Create Account
                  </Link>
                </p>
                <p className="text-[11px] text-slate-500">
                  Need to verify your email?{' '}
                  <Link to="/verify-email" className="font-semibold text-slate-700 hover:text-teal-700">
                    Resend verification link
                  </Link>
                </p>
              </div>
            </>
          )}
        </div>

        <div className="mt-6 text-center text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
          <span>Encrypted JWT &bull; Role-Based Access Control</span>
        </div>
      </div>
    </div>
  );
};
