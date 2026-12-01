import { useState } from 'react';
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { ActionButton, Field, Heading, InlineError, Screen, styles } from '@/components/student-ui';

export default function Register() {
  const { login, clearMessage } = useAuth();
  const [step, setStep] = useState(1); // 1 = Student ID + Email, 2 = OTP + Password
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [recordInfo, setRecordInfo] = useState(null);
  const [otpMessage, setOtpMessage] = useState('');

  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function requestOtp() {
    if (busy) return;
    clearMessage();
    setError('');
    if (!identifier.trim() || !email.trim()) {
      setError('Please enter your Student ID (Roll #) and University Email.');
      return;
    }
    setBusy(true);
    try {
      const res = await api('/auth/otp/request', {
        method: 'POST',
        auth: false,
        body: {
          role: 'student',
          identifier: identifier.trim(),
          email: email.trim().toLowerCase(),
        },
      });
      setRecordInfo(res.record || null);
      setOtpMessage(res.message || 'OTP sent.');
      setStep(2);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function verifyAndActivate() {
    if (busy) return;
    clearMessage();
    setError('');
    if (otp.trim().length !== 6) {
      setError('Please enter the 6-digit OTP.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      await api('/auth/otp/verify-register', {
        method: 'POST',
        auth: false,
        body: {
          role: 'student',
          identifier: identifier.trim(),
          email: normalizedEmail,
          otp: otp.trim(),
          password,
        },
      });
      await login(normalizedEmail, password);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Heading
        title="Student Account Activation"
        subtitle={
          step === 1
            ? 'Enter your Student ID and university email to receive a one-time OTP.'
            : 'Enter the 6-digit OTP and set your password.'
        }
      />

      {step === 1 ? (
        <View style={styles.form}>
          <Field
            label="Student ID (Roll #)"
            placeholder="BSCS-2023-001"
            autoCapitalize="characters"
            value={identifier}
            editable={!busy}
            onChangeText={setIdentifier}
          />
          <Field
            label="University Email"
            placeholder="student@gcu.edu.pk"
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            value={email}
            editable={!busy}
            onChangeText={setEmail}
          />
          <InlineError message={error} />
          <ActionButton title="Verify & Send OTP" loading={busy} onPress={requestOtp} />
          <ActionButton
            title="Already have an account? Sign in"
            secondary
            disabled={busy}
            onPress={() => { clearMessage(); router.replace('/login'); }}
          />
        </View>
      ) : (
        <View style={styles.form}>
          {recordInfo ? (
            <View style={{ backgroundColor: '#F1F5F9', padding: 12, borderRadius: 10, marginBottom: 8 }}>
              <Text style={{ fontWeight: '700', fontSize: 15, color: '#0F172A' }}>{recordInfo.full_name}</Text>
              <Text style={{ fontSize: 13, color: '#475569', marginTop: 2 }}>
                {recordInfo.identifier} · {recordInfo.department}
              </Text>
              <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>{recordInfo.email}</Text>
            </View>
          ) : null}

          {otpMessage ? (
            <Text style={{ fontSize: 13, color: '#0369A1', marginBottom: 4 }}>{otpMessage}</Text>
          ) : null}

          <Field
            label="6-Digit OTP"
            placeholder="123456"
            keyboardType="numeric"
            maxLength={6}
            value={otp}
            editable={!busy}
            onChangeText={(v) => setOtp(v.replace(/[^0-9]/g, ''))}
          />
          <Field
            label="New Password"
            autoCapitalize="none"
            secureTextEntry
            autoComplete="new-password"
            value={password}
            editable={!busy}
            onChangeText={setPassword}
          />
          <Field
            label="Confirm Password"
            autoCapitalize="none"
            secureTextEntry
            autoComplete="new-password"
            value={confirm}
            editable={!busy}
            onChangeText={setConfirm}
          />
          <InlineError message={error} />
          <ActionButton title="Verify OTP & Activate" loading={busy} onPress={verifyAndActivate} />
          <ActionButton title="Resend OTP" secondary disabled={busy} onPress={requestOtp} />
          <ActionButton
            title="← Change ID / Email"
            secondary
            disabled={busy}
            onPress={() => { setStep(1); setError(''); setOtp(''); }}
          />
        </View>
      )}
    </Screen>
  );
}
