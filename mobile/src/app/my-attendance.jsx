import { useCallback, useEffect, useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { api } from '../../lib/api';
import { describeApiError } from '../../lib/messages';
import { ActionButton, Heading, InlineError, Screen, styles } from '@/components/student-ui';

function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function MyAttendance() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api('/student/my-attendance');
      setData(res);
    } catch (err) {
      setError(describeApiError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const summary = data?.summary;
  const subjects = data?.subjects || [];
  const records = data?.records || [];

  return (
    <Screen>
      <Heading
        title="My Attendance"
        subtitle="Overall & subject-wise verified attendance summary"
      />
      <InlineError message={error} />
      {loading && data === null ? (
        <View style={local.center}>
          <ActivityIndicator color="#173f7a" />
          <Text style={styles.body}>Loading attendance…</Text>
        </View>
      ) : (
        <>
          {summary ? (
            <View style={local.summaryCard}>
              <Text style={local.summaryLabel}>OVERALL ATTENDANCE</Text>
              <Text style={local.pctBig}>
                {summary.percentage != null ? `${summary.percentage}%` : '—'}
              </Text>
              <View style={local.statsRow}>
                <Text style={local.statItem}>Conducted: {summary.conducted}</Text>
                <Text style={local.statPresent}>Present: {summary.present}</Text>
                <Text style={local.statAbsent}>Absent: {summary.absent}</Text>
              </View>
            </View>
          ) : null}

          {subjects.length > 0 ? (
            <View style={local.section}>
              <Text style={local.sectionTitle}>By Subject</Text>
              {subjects.map((sub) => (
                <View key={sub.subject} style={styles.card}>
                  <View style={local.row}>
                    <Text style={local.course}>{sub.subject}</Text>
                    <Text style={local.pctBadge}>
                      {sub.percentage != null ? `${sub.percentage}%` : '—'}
                    </Text>
                  </View>
                  <Text style={styles.body}>
                    Conducted: {sub.conducted} · Present: {sub.present} · Absent: {sub.absent}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={local.section}>
            <Text style={local.sectionTitle}>Check-in History</Text>
            {records.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.body}>No attendance marked yet. Tap Mark Attendance when your instructor starts a session.</Text>
              </View>
            ) : (
              records.map((rec) => (
                <View key={rec.id} style={styles.card}>
                  <View style={local.row}>
                    <Text style={local.course}>{rec.course_code}</Text>
                    <Text style={local.badge}>{rec.status}</Text>
                  </View>
                  <Text style={styles.body}>Room {rec.room} · {formatDateTime(rec.checked_in_at)}</Text>
                  {rec.onchain_tx_hash ? (
                    <Text style={local.tx}>Tx: {rec.onchain_tx_hash.slice(0, 14)}…{rec.onchain_tx_hash.slice(-8)}</Text>
                  ) : null}
                </View>
              ))
            )}
          </View>
        </>
      )}
      <ActionButton title="Refresh" secondary loading={loading} onPress={load} />
      <ActionButton title="Back to Home" secondary onPress={() => router.replace('/')} />
    </Screen>
  );
}

const local = StyleSheet.create({
  center: { alignItems: 'center', gap: 10, paddingVertical: 20 },
  summaryCard: {
    backgroundColor: '#eff6ff', borderWidth: 1, borderColor: '#bfdbfe',
    borderRadius: 16, padding: 16, alignItems: 'center', gap: 6,
  },
  summaryLabel: { fontSize: 11, fontWeight: '700', color: '#1e40af', letterSpacing: 1 },
  pctBig: { fontSize: 34, fontWeight: '800', color: '#173f7a' },
  statsRow: { flexDirection: 'row', gap: 14, marginTop: 4 },
  statItem: { fontSize: 13, fontWeight: '600', color: '#334155' },
  statPresent: { fontSize: 13, fontWeight: '700', color: '#15803d' },
  statAbsent: { fontSize: 13, fontWeight: '700', color: '#b91c1c' },
  section: { gap: 8, marginTop: 6 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: '#334155', marginBottom: 2 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  course: { fontSize: 16, fontWeight: '700', color: '#0f172a' },
  pctBadge: {
    fontSize: 13, fontWeight: '800', color: '#173f7a',
    backgroundColor: '#dbeafe', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999,
  },
  badge: {
    fontSize: 12, fontWeight: '700', color: '#15803d',
    backgroundColor: '#dcfce7', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999,
  },
  tx: { fontSize: 11, color: '#475569', marginTop: 4, fontFamily: 'monospace' },
});
