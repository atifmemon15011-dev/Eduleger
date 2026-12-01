import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Button from "../components/ui/Button.jsx";
import Card from "../components/ui/Card.jsx";
import StatusBanner from "../components/ui/StatusBanner.jsx";
import { api } from "../lib/api.js";
const MIN_PASSWORD_LENGTH = 8;

const INPUT_CLASS =
  "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink " +
  "focus:outline-2 focus:outline-primary disabled:opacity-60";
const LABEL_CLASS = "text-xs font-bold uppercase tracking-wide text-ink-muted";

const ROLES = {
  hod: {
    title: "HOD Account Activation",
    description: "Enter your Employee ID and official email. We will verify your whitelist record and send a one-time OTP.",
    idLabel: "Employee ID",
    idPlaceholder: "FAC-CS-001",
    successTitle: "HOD account activated",
  },
  faculty: {
    title: "Faculty Account Activation",
    description: "Enter your Employee ID and official email. We will verify your whitelist record and send a one-time OTP.",
    idLabel: "Employee ID",
    idPlaceholder: "FAC-CS-001",
    successTitle: "Faculty account activated",
  },
  student: {
    title: "Student Account Activation",
    description: "Enter your Student ID (Roll #) and university email to receive a one-time OTP and set your password.",
    idLabel: "Student ID (Roll #)",
    idPlaceholder: "BSCS-2023-001",
    successTitle: "Student account activated",
  },
};

export default function RegisterPage({ role }) {
  const navigate = useNavigate();
  const config = ROLES[role] || ROLES.faculty;

  const [step, setStep] = useState(1);
  const [identifier, setIdentifier] = useState("");
  const [email, setEmail] = useState("");
  const [recordInfo, setRecordInfo] = useState(null);
  const [otpMessage, setOtpMessage] = useState("");

  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [created, setCreated] = useState(null);

  async function handleRequestOtp(e) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await api("/auth/otp/request", {
        method: "POST",
        body: {
          role,
          identifier: identifier.trim(),
          email: email.trim().toLowerCase(),
        },
      });
      setRecordInfo(res.record || null);
      setOtpMessage(res.message || "OTP sent.");
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyAndActivate(e) {
    e.preventDefault();
    if (busy) return;
    setError(null);

    if (otp.trim().length !== 6) {
      setError("Please enter the 6-digit OTP.");
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (password !== confirm) {
      setError("The two passwords don't match.");
      return;
    }

    setBusy(true);
    try {
      const res = await api("/auth/otp/verify-register", {
        method: "POST",
        body: {
          role,
          identifier: identifier.trim(),
          email: email.trim().toLowerCase(),
          otp: otp.trim(),
          password,
        },
      });
      setCreated(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <main className="page page-centered">
        <Card className="w-full max-w-md">
          <StatusBanner tone="success" title={config.successTitle} detail={created.message}>
            Sign in with your university email and the password you just set.
          </StatusBanner>
          <Button className="mt-4 w-full" onClick={() => navigate("/login")}>
            Go to login
          </Button>
        </Card>
      </main>
    );
  }

  return (
    <main className="page page-centered">
      <Card className="w-full max-w-md" title={config.title} description={config.description}>
        {step === 1 ? (
          <form onSubmit={handleRequestOtp} className="flex flex-col gap-4" aria-busy={busy}>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="reg-id" className={LABEL_CLASS}>{config.idLabel}</label>
              <input
                id="reg-id"
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={config.idPlaceholder}
                disabled={busy}
                className={INPUT_CLASS}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="reg-email" className={LABEL_CLASS}>Official Email</label>
              <input
                id="reg-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@gcu.edu.pk"
                disabled={busy}
                className={INPUT_CLASS}
              />
            </div>
            {error ? <StatusBanner tone="error" title="Verification failed">{error}</StatusBanner> : null}
            <Button type="submit" loading={busy} className="w-full">
              Verify & Send OTP
            </Button>
          </form>
        ) : (
          <form onSubmit={handleVerifyAndActivate} className="flex flex-col gap-4" aria-busy={busy}>
            {recordInfo ? (
              <div className="rounded-lg border border-line bg-surface-muted p-3 text-xs space-y-1">
                <div className="font-bold text-ink">{recordInfo.full_name}</div>
                <div className="text-ink-muted">
                  {recordInfo.identifier} · {recordInfo.department}
                  {recordInfo.programme ? ` · ${recordInfo.programme} ${recordInfo.batch_year} ${recordInfo.section_letter}` : ""}
                </div>
                <div className="text-ink-muted">{recordInfo.email}</div>
              </div>
            ) : null}

            <StatusBanner tone="info" title="OTP Ready">{otpMessage}</StatusBanner>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="reg-otp" className={LABEL_CLASS}>6-Digit OTP</label>
              <input
                id="reg-otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="123456"
                disabled={busy}
                className={`${INPUT_CLASS} font-mono tracking-widest`}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="reg-pass" className={LABEL_CLASS}>New Password</label>
              <input
                id="reg-pass"
                type="password"
                required
                minLength={MIN_PASSWORD_LENGTH}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={busy}
                className={INPUT_CLASS}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="reg-confirm" className={LABEL_CLASS}>Confirm Password</label>
              <input
                id="reg-confirm"
                type="password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                disabled={busy}
                className={INPUT_CLASS}
              />
            </div>

            {error ? <StatusBanner tone="error" title="Could not activate">{error}</StatusBanner> : null}

            <Button type="submit" loading={busy} className="w-full">
              Verify OTP & Activate Account
            </Button>

            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                disabled={busy}
                onClick={() => { setStep(1); setError(null); setOtp(""); }}
                className="text-ink-muted hover:text-ink hover:underline"
              >
                ← Change ID / Email
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleRequestOtp}
                className="font-semibold text-primary hover:underline"
              >
                Resend OTP
              </button>
            </div>
          </form>
        )}

        <p className="mt-5 border-t border-line pt-4 text-sm text-ink-muted">
          Already activated?{" "}
          <Link to="/login" className="text-primary underline-offset-4 hover:underline">
            Sign in
          </Link>
        </p>
      </Card>
    </main>
  );
}
