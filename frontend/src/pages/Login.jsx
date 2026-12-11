import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, Mail, Share2, ShieldCheck, KeyRound } from "lucide-react";
import { api } from "../lib/api.js";
import { deviceLabel, getDeviceId, isEmail, maskEmail } from "../lib/format.js";
import { useAuth } from "../context/AuthContext.jsx";
import { Alert, Button, Card, Field } from "../components/ui.jsx";

export default function Login({ mode = "signin" }) {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [step, setStep] = useState("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const copy = mode === "register"
    ? { title: "Create your account", cta: "Send me a code", note: "Enter your email. We create your account the first time you verify it." }
    : { title: "Welcome back", cta: "Send me a code", note: "We will email you a 6-digit code. No password needed." };

  async function requestCode(e) {
    e?.preventDefault();
    const value = email.trim().toLowerCase();
    if (!isEmail(value)) {
      setError("Enter a valid email address, for example you@example.com.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.post("/auth/send-otp", { email: value });
      setEmail(value);
      setStep("code");
      setCooldown(60);
      setInfo("Code sent. Check your inbox, and spam folder too. It expires in 5 minutes.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(e) {
    e.preventDefault();
    if (!/^\d{6}$/.test(otp)) {
      setError("Enter the 6-digit code.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/auth/verify-otp", { email, otp, deviceId: getDeviceId(), deviceName: deviceLabel() });
      signIn(data);
      const from = location.state?.from;
      navigate(from ? `${from.pathname}${from.search || ""}${from.hash || ""}` : "/app/dashboard", { replace: true });
    } catch (err) {
      setError(err.message);
      setOtp("");
    } finally {
      setBusy(false);
    }
  }

  async function tryDemo() {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/auth/demo");
      signIn(data);
      navigate("/app/dashboard", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-ink-900 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600"><Share2 className="h-4 w-4" aria-hidden /></span>
          <span className="text-sm font-semibold">Device Sync Pro</span>
        </Link>
        <div className="max-w-md">
          <h2 className="text-3xl font-semibold leading-tight">Send anything between your devices, and to the people you choose.</h2>
          <ul className="mt-8 space-y-4 text-sm text-ink-300">
            <li className="flex gap-3"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" aria-hidden /> Codes are hashed and expire in five minutes.</li>
            <li className="flex gap-3"><KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" aria-hidden /> Revoke any device and its access ends at once.</li>
          </ul>
        </div>
        <p className="text-xs text-ink-500">Device Sync Pro</p>
      </aside>

      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <Link to="/" className="mb-10 flex items-center gap-2 text-sm text-ink-500 hover:text-ink-900 lg:hidden">
            <ArrowLeft className="h-4 w-4" aria-hidden /> Back
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight text-ink-900">{copy.title}</h1>
          <p className="mt-1.5 text-sm text-ink-500">{copy.note}</p>

          <Card className="mt-8 p-6">
            {step === "email" ? (
              <div>
              <form onSubmit={requestCode} className="space-y-5" noValidate>
                <Field id="email" label="Email address" error={error}>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden />
                    <input id="email" type="email" inputMode="email" autoComplete="email" className="field pl-9" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
                  </div>
                </Field>
                <Button type="submit" className="w-full" loading={busy} size="lg">{copy.cta}</Button>
              </form>
              <div className="mt-4 flex items-center gap-3 text-xs text-slate-400">
                <span className="h-px flex-1 bg-slate-200" /> or <span className="h-px flex-1 bg-slate-200" />
              </div>
              <button
                type="button"
                onClick={tryDemo}
                disabled={busy}
                className="mt-4 w-full rounded-xl border border-slate-300 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Try the demo account
              </button>
              <p className="mt-2 text-center text-xs text-slate-400">Shared demo account. Files reset every hour.</p>
              </div>
            ) : (
              <form onSubmit={verify} className="space-y-5" noValidate>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-ink-600">Code sent to <span className="font-medium text-ink-900">{maskEmail(email)}</span></span>
                  <button type="button" className="text-brand-600 hover:underline" onClick={() => { setStep("email"); setError(""); setInfo(""); }}>Change</button>
                </div>
                {info && <Alert tone="info">{info}</Alert>}
                <Field id="otp" label="6-digit code" error={error}>
                  <input
                    id="otp" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
                    className="field text-center font-mono text-xl tracking-[0.5em]" placeholder="000000"
                    value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} autoFocus
                  />
                </Field>
                <Button type="submit" className="w-full" size="lg" loading={busy} disabled={otp.length !== 6}>Verify and continue</Button>
                <div className="text-center text-sm text-ink-500">
                  {cooldown > 0 ? <span>Resend in {cooldown}s</span> : (
                    <button type="button" onClick={requestCode} className="font-medium text-brand-600 hover:underline" disabled={busy}>Resend code</button>
                  )}
                </div>
              </form>
            )}
          </Card>

          <p className="mt-6 text-center text-sm text-ink-500">
            {mode === "register"
              ? <>Already have an account? <Link className="font-medium text-brand-600" to="/login">Sign in</Link></>
              : <>New here? <Link className="font-medium text-brand-600" to="/register">Create an account</Link></>}
          </p>
        </div>
      </main>
    </div>
  );
}
