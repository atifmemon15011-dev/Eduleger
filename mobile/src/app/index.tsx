import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { useAuth } from '../../lib/auth';
import { enrollDevice, isEnrolled } from '../../lib/device';
import { messages } from '../../lib/messages';
import { ActionButton, Heading, InlineError, Screen, styles } from '@/components/student-ui';

export default function Home() {
  const { user, profile, logout } = useAuth();
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const enrolled = await isEnrolled();
        if (active && !enrolled) {
          await enrollDevice();
        }
      } catch {
        /* silently handled during verification */
      }
    })();
    return () => { active = false; };
  }, [user?.id]);

  async function signOut() {
    try {
      await logout();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : messages.home.logoutFailed);
    }
  }

  return (
    <Screen>
      <Heading title={messages.home.title} subtitle={messages.home.subtitle} />
      <View style={styles.card}>
        <Text style={styles.label}>{messages.home.fullName}</Text>
        <Text style={styles.value}>{user?.fullName}</Text>
        <Text style={styles.label}>{messages.home.rollNumber}</Text>
        <Text style={styles.value}>{profile?.rollNumber ?? messages.home.notAvailable}</Text>
      </View>

      <ActionButton title={messages.home.timetable} secondary onPress={() => router.push('/timetable')} />
      <ActionButton title="My Attendance" secondary onPress={() => router.push('/my-attendance')} />
      <ActionButton
        title={messages.home.markAttendance}
        onPress={() => router.push('/attendance')}
      />
      <Text style={styles.body}>Verify with Face or Fingerprint, then scan your class QR code.</Text>
      <InlineError message={error} />
      <ActionButton title={messages.home.logout} secondary onPress={signOut} />
    </Screen>
  );
}
