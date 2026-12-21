import React, { useState, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  User,
  Mail,
  Phone,
  Lock,
  ShieldCheck,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  Info,
  Calendar,
  Building2,
  FileText
} from 'lucide-react';
import { AuthService } from '../../services/authService';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { AuthFlowLogo } from '../../components/common/Logo';
import { PatientRegistrationData } from '../../types';
import { GoogleSignInButton } from '../../components/auth/GoogleSignInButton';

const INSURANCE_PROVIDERS = [
  '',
  'Apex Care National Health Plan',
  'Horizon Blue Shield Alliance',
  'MetroHealth Community Care',
  'UnitedHealth Comprehensive Care',
  'Aetna Open Choice PPO',
  'Cigna Healthspring Alliance',
  'Medicare Advantage Primary'
];

export const PatientRegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const { authenticateSession } = useAuthFlow();

  const [formData, setFormData] = useState<PatientRegistrationData>({
    firstName: '',
    lastName: '',
    email: '',
    phoneNumber: '',
    password: '',
    confirmPassword: '',
    termsAccepted: false,
    dateOfBirth: '',
    insuranceProvider: '',
    insurancePolicyNumber: ''
  });

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingGoogleCredential, setPendingGoogleCredential] = useState<string | null>(null);

  const termsRef = useRef(formData.termsAccepted);
  termsRef.current = formData.termsAccepted;
  const phoneRef = useRef(formData.phoneNumber);
  phoneRef.current = formData.phoneNumber;

  const passwordStrength = AuthService.checkPasswordStrength(formData.password);

  const completeGoogleRegistration = useCallback(async (credential: string) => {
    setErrorMessage(null);
    setLoading(true);
    setGoogleLoading(true);
    try {
      const authResult = await AuthService.authenticateWithGoogle({
        credential,
        mode: 'register',
        termsAccepted: true,
        phoneNumber: phoneRef.current.trim() || undefined
      });
      authenticateSession(authResult.token, authResult.user, authResult.role);
      navigate(authResult.redirectUrl, { replace: true });
    } catch (err: any) {
      setErrorMessage(err?.message || 'Google sign-up could not be completed. Please try again.');
    } finally {
      setLoading(false);
      setGoogleLoading(false);
      setPendingGoogleCredential(null);
    }
  }, [authenticateSession, navigate]);

  const handleGoogleCredential = useCallback(async (credential: string) => {
    setErrorMessage(null);
    if (!termsRef.current) {
      setPendingGoogleCredential(credential);
      setErrorMessage('Please accept the Terms & Conditions checkbox below, then click "Complete Google Sign-Up".');
      return;
    }
    await completeGoogleRegistration(credential);
  }, [completeGoogleRegistration]);

  const handleGoogleError = useCallback((msg: string) => {
    setErrorMessage(msg);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const firstNameVal = (formData.firstName || '').trim();
    const lastNameVal = (formData.lastName || '').trim();

    if (!firstNameVal || !lastNameVal) {
      setErrorMessage('First name and last name are required.');
      return;
    }
    if (!formData.email.trim()) {
      setErrorMessage('Email address is required.');
      return;
    }
    if (!formData.phoneNumber.trim()) {
      setErrorMessage('Phone number is required.');
      return;
    }
    if (formData.password !== formData.confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }
    if (passwordStrength.score < 5) {
      setErrorMessage('Password must be at least 8 characters and include uppercase, lowercase, number, and special character.');
      return;
    }
    if (!formData.termsAccepted) {
      setErrorMessage('You must accept the Terms & Conditions to create an account.');
      return;
    }

    setLoading(true);
    try {
      const res = await AuthService.registerPatient({
        ...formData,
        firstName: firstNameVal,
        lastName: lastNameVal,
        email: formData.email.trim(),
        phoneNumber: formData.phoneNumber.trim()
      });

      // Never auto-login after email/password registration; require email verification first
      navigate('/verify-email', {
        replace: true,
        state: {
          email: formData.email.trim(),
          fromRegistration: true,
          message: res.message,
          emailDispatched: Boolean(res.emailDispatched)
        }
      });
    } catch (err: any) {
      setErrorMessage(err.message || 'Unable to register patient account.');
    } finally {
      setLoading(false);
    }
  };

  const getStrengthBarColor = () => {
    if (passwordStrength.score <= 2) return 'bg-rose-500';
    if (passwordStrength.score <= 4) return 'bg-amber-500';
    return 'bg-emerald-500';
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-8 sm:py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-xl">
        <div className="flex justify-center mb-6">
          <AuthFlowLogo size="lg" showWordmark={true} />
        </div>

        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Patient Registration</h1>
        </div>

        <div className="mb-6 p-3.5 rounded-xl bg-teal-50/80 border border-teal-200/80 flex items-start gap-2.5 text-xs text-teal-900 leading-relaxed">
          <Info className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold block text-teal-950">Patient Account Registration</span>
            Public registration is restricted to <strong>Patient</strong> accounts. Physician, Hospital Staff, Insurance Reviewer, and Administrator accounts are provisioned exclusively by system administrators.
          </div>
        </div>

        <div className="bg-white py-8 px-6 sm:px-10 rounded-2xl border border-slate-200 shadow-xl space-y-5">
          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs space-y-2">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="flex-1 font-medium">{errorMessage}</div>
              </div>
              {pendingGoogleCredential && formData.termsAccepted && (
                <div className="pl-6">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void completeGoogleRegistration(pendingGoogleCredential)}
                    className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    Complete Google Sign-Up
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="space-y-2.5">
            <GoogleSignInButton
              mode="register"
              onCredential={handleGoogleCredential}
              onError={handleGoogleError}
              disabled={loading}
              loading={googleLoading}
            />
            {pendingGoogleCredential && !formData.termsAccepted && (
              <p className="text-[11px] text-amber-700 font-medium text-center">
                Google account verified. Check the Terms &amp; Conditions box below to finish creating your Patient account.
              </p>
            )}
          </div>

          <div className="relative flex items-center py-0.5">
            <div className="flex-grow border-t border-slate-200" />
            <span className="shrink mx-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Or register with email
            </span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  First Name <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={formData.firstName}
                    onChange={(e) => setFormData(p => ({ ...p, firstName: e.target.value }))}
                    placeholder="First name"
                    className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Last Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.lastName}
                  onChange={(e) => setFormData(p => ({ ...p, lastName: e.target.value }))}
                  placeholder="Last name"
                  className="w-full px-3 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email Address <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="email"
                  required
                  value={formData.email}
                  onChange={(e) => setFormData(p => ({ ...p, email: e.target.value }))}
                  placeholder="name@domain.com"
                  className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Phone Number <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="tel"
                  required
                  value={formData.phoneNumber}
                  onChange={(e) => setFormData(p => ({ ...p, phoneNumber: e.target.value }))}
                  placeholder="+1 (555) 234-5678"
                  className="w-full pl-9 pr-3 py-2.5 text-xs font-mono rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
            </div>

            {/* Optional Insurance & DOB */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Date of Birth</label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="date"
                    value={formData.dateOfBirth || ''}
                    onChange={(e) => setFormData(p => ({ ...p, dateOfBirth: e.target.value }))}
                    className="w-full pl-8 pr-2 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Insurance Provider</label>
                <div className="relative">
                  <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                  <select
                    value={formData.insuranceProvider || ''}
                    onChange={(e) => setFormData(p => ({ ...p, insuranceProvider: e.target.value }))}
                    className="w-full pl-8 pr-2 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                  >
                    <option value="">Optional</option>
                    {INSURANCE_PROVIDERS.filter(Boolean).map(p => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Policy Number</label>
                <div className="relative">
                  <FileText className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={formData.insurancePolicyNumber || ''}
                    onChange={(e) => setFormData(p => ({ ...p, insurancePolicyNumber: e.target.value }))}
                    placeholder="Optional"
                    className="w-full pl-8 pr-2 py-2 text-xs font-mono rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500 uppercase"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Password <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={formData.password}
                    onChange={(e) => setFormData(p => ({ ...p, password: e.target.value }))}
                    placeholder="Min. 8 characters"
                    className="w-full pl-9 pr-9 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Confirm Password <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    value={formData.confirmPassword}
                    onChange={(e) => setFormData(p => ({ ...p, confirmPassword: e.target.value }))}
                    placeholder="Confirm password"
                    className="w-full pl-9 pr-9 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            {formData.password && (
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 font-medium">Password Complexity</span>
                  <span className="font-semibold text-slate-700 tabular-nums">{passwordStrength.score}/5 checks</span>
                </div>
                <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${getStrengthBarColor()}`}
                    style={{ width: `${(passwordStrength.score / 5) * 100}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1 text-[10px] text-slate-500 pt-1">
                  <span className={passwordStrength.hasMinLength ? 'text-emerald-700 font-medium' : ''}>• 8+ chars</span>
                  <span className={passwordStrength.hasUpper ? 'text-emerald-700 font-medium' : ''}>• Uppercase</span>
                  <span className={passwordStrength.hasLower ? 'text-emerald-700 font-medium' : ''}>• Lowercase</span>
                  <span className={passwordStrength.hasNumber ? 'text-emerald-700 font-medium' : ''}>• Number</span>
                  <span className={passwordStrength.hasSpecial ? 'text-emerald-700 font-medium' : ''}>• Special char</span>
                </div>
              </div>
            )}

            <label className="flex items-start gap-2.5 pt-2 cursor-pointer text-xs text-slate-600">
              <input
                type="checkbox"
                checked={formData.termsAccepted}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setFormData(p => ({ ...p, termsAccepted: checked }));
                }}
                className="mt-0.5 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              <span>
                I agree to the AuthFlow AI Terms &amp; Conditions and consent to protected healthcare authorization communications.
              </span>
            </label>

            {pendingGoogleCredential && formData.termsAccepted && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void completeGoogleRegistration(pendingGoogleCredential)}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold text-teal-900 bg-teal-50 border border-teal-300 hover:bg-teal-100 transition-colors cursor-pointer"
              >
                <span>Complete Google Sign-Up</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl shadow-sm text-xs font-semibold text-white bg-teal-600 hover:bg-teal-500 active:bg-teal-700 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {loading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Creating Account...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Create Patient Account</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>

          <div className="pt-4 border-t border-slate-100 text-center">
            <p className="text-xs text-slate-600">
              Already have an account?{' '}
              <Link to="/login" className="font-semibold text-teal-700 hover:text-teal-800">
                Sign In
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
