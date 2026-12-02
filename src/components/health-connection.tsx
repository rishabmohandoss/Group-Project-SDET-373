import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Platform } from 'react-native';
import { s, blue } from './mise';
import { readAppleHealth } from '@/services/apple-health';
import { backendConfigured, Parse } from '@/lib/back4app';
import { healthUser, loadHealthSnapshot, saveHealthSnapshot, removeHealthSnapshot } from '@/lib/health-account';
import type { HealthSnapshot } from '@/lib/health-data';
import {
  connectWearable, disconnectWearable, getConnection, getStoredSnapshot, readSimulatedWearable,
  simulatedWearable, storeSnapshot, wearableModel, type WearableConnection,
} from '@/lib/wearable';

const isAndroid = Platform.OS === 'android';
const appName = isAndroid ? 'Health Connect' : 'Apple Health';
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

// Saves to the signed-in account when there is one; readings stay on the phone either way.
async function saveToAccountIfSignedIn(snapshot: HealthSnapshot) {
  if (!backendConfigured) return;
  const user = await Parse.User.currentAsync().catch(() => null);
  if (user?.id) await saveHealthSnapshot(snapshot, user.id).catch(() => {});
}

export default function HealthConnection({ onSnapshot }: { onSnapshot?: (s: HealthSnapshot | null) => void }) {
  const [snapshot,setSnapshotState] = useState<HealthSnapshot | null>(null);
  const [connection,setConnection] = useState<WearableConnection | null>(null);
  const [busy,setBusy] = useState(false);
  const [step,setStep] = useState('');
  const [message,setMessage] = useState('');
  const setSnapshot = (next: HealthSnapshot | null) => { setSnapshotState(next); onSnapshot?.(next); };

  useFocusEffect(useCallback(() => {
    let active = true;
    if (simulatedWearable) {
      Promise.all([getConnection(), getStoredSnapshot()]).then(async ([c, stored]) => {
        if (!active) return;
        setConnection(c);
        if (!c) { setSnapshot(null); return; }
        // Refresh on open so steps keep up with the day.
        const next = await readSimulatedWearable();
        await storeSnapshot(next);
        if (active) setSnapshot(next ?? stored);
      });
    } else {
      loadHealthSnapshot().then(value => {if(active)setSnapshot(value);})
        .catch(error => {if(active)setMessage(error instanceof Error ? error.message : 'Unable to load readings.');});
    }
    return () => {active=false;};
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]));

  const connect = async () => {
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      setStep('Searching for nearby devices…'); await wait(1600);
      setStep(`Pairing with ${wearableModel}…`); await wait(1400);
      const c = await connectWearable();
      setStep('Reading steps, heart rate and sleep…'); await wait(1000);
      const next = await readSimulatedWearable();
      await storeSnapshot(next); await saveToAccountIfSignedIn(next);
      setConnection(c); setSnapshot(next); setMessage(`${wearableModel} connected.`);
    } finally { setBusy(false); setStep(''); }
  };

  const sync = async () => {
    if (busy) return;
    setBusy(true);setMessage('');
    try {
      if (simulatedWearable) {
        setStep(`Syncing with ${wearableModel}…`); await wait(1200);
        const next = await readSimulatedWearable();
        await storeSnapshot(next); await saveToAccountIfSignedIn(next);
        setSnapshot(next); setMessage('Up to date.');
        return;
      }
      const user = await healthUser();
      const next = await readAppleHealth();
      if (next.steps === null && next.restingHeartRate === null && next.sleepMinutes === null) {
        setMessage('No readable data found. Check MISE permissions in ' + appName + ' and let your wearable finish syncing.');
        return;
      }
      await saveHealthSnapshot(next,user.id!);
      setSnapshot(next);setMessage('Readings saved to your account.');
    } catch(error) {setMessage(error instanceof Error ? error.message : 'Sync failed. Try again.');}
    finally {setBusy(false); setStep('');}
  };

  const remove = async () => {
    setBusy(true);
    try {
      if (simulatedWearable) {
        await disconnectWearable();
        if (backendConfigured && await Parse.User.currentAsync().catch(() => null)) await removeHealthSnapshot().catch(() => {});
        setConnection(null); setSnapshot(null); setMessage(`${wearableModel} disconnected.`);
        return;
      }
      await removeHealthSnapshot();setSnapshot(null);setMessage('Saved readings removed. Manage MISE permissions in Apple Health to revoke access.');
    }
    catch(error) {setMessage(error instanceof Error ? error.message : 'Unable to remove readings.');}
    finally {setBusy(false);}
  };

  const connected = simulatedWearable ? !!connection : !!snapshot;
  return <View style={s.card}>
    <Text style={s.label}>YOUR WEARABLES · {appName.toUpperCase()}</Text>
    <Text style={s.heading}>{connected ? `${wearableModel} · Connected` : isAndroid ? 'Pixel Watch, Fitbit and compatible apps' : 'Apple Watch and compatible apps'}</Text>
    {!connected ? <Text style={s.body}>{isAndroid ? 'Reads steps, resting heart rate, and sleep from Health Connect. Pixel Watch and Fitbit data appear there once the Fitbit app syncs to Health Connect.' : 'Reads steps, resting heart rate, and sleep from Apple Health. WHOOP can contribute supported readings when Apple Health sharing is enabled in the WHOOP app.'}</Text> : null}
    {snapshot ? <View style={{gap:6}}>
      <Text style={s.label}>LAST SYNC · {new Date(snapshot.syncedAt).toLocaleString()}</Text>
      <Text style={s.body}>Steps today: {snapshot.steps != null ? snapshot.steps.toLocaleString() : 'Unavailable'}</Text>
      <Text style={s.body}>Resting heart rate: {snapshot.restingHeartRate != null ? `${Math.round(snapshot.restingHeartRate)} bpm` : 'Unavailable'}</Text>
      <Text style={s.body}>Sleep: {snapshot.sleepMinutes != null ? `${Math.floor(snapshot.sleepMinutes/60)}h ${snapshot.sleepMinutes%60}m` : 'Unavailable'} last night</Text>
      <Text style={s.small}>Source: {snapshot.sources.join(', ') || appName}</Text>
    </View> : null}
    {busy && step ? <View style={{flexDirection:'row',alignItems:'center',gap:10}}><ActivityIndicator color={blue}/><Text style={s.small}>{step}</Text></View> : null}
    {connected
      ? <Pressable accessibilityRole="button" disabled={busy} onPress={sync} style={s.button}>
          {busy ? <ActivityIndicator color="white"/> : <Text style={s.buttonText}>Sync now</Text>}
        </Pressable>
      : <Pressable accessibilityRole="button" disabled={busy} onPress={simulatedWearable ? connect : sync} style={s.button}>
          {busy ? <ActivityIndicator color="white"/> : <Text style={s.buttonText}>{simulatedWearable ? `Connect ${wearableModel}` : 'Read and save to my account'}</Text>}
        </Pressable>}
    {message ? <Text accessibilityLiveRegion="polite" style={s.small}>{message}</Text> : null}
    {connected ? <Pressable disabled={busy} onPress={remove}><Text style={[s.link,{color:blue}]}>{simulatedWearable ? 'Disconnect watch' : 'Remove saved readings'}</Text></Pressable> : null}
  </View>;
}
