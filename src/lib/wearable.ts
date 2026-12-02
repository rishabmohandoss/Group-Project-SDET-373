import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { healthAvailabilityMessage } from '@/services/apple-health';
import type { HealthSnapshot } from './health-data';

/**
 * Developer note: native health readers only exist in a development build. In Expo Go and on
 * the web (where `healthAvailabilityMessage` is set) the watch connection is simulated here:
 * readings are generated per day so they stay stable across syncs and change day to day.
 * In a development build the real Apple Health / Health Connect readers are used instead.
 */
export const simulatedWearable = !!healthAvailabilityMessage;

export const wearableModel = Platform.OS === 'android' ? 'Pixel Watch 3' : 'Apple Watch Series 9';

const CONNECTION_KEY = 'mise.wearable.connection';
const SNAPSHOT_KEY = 'mise.wearable.snapshot';

export type WearableConnection = { model: string; connectedAt: string };

export async function getConnection(): Promise<WearableConnection | null> {
  const raw = await AsyncStorage.getItem(CONNECTION_KEY);
  return raw ? JSON.parse(raw) : null;
}

export async function connectWearable(): Promise<WearableConnection> {
  const connection = { model: wearableModel, connectedAt: new Date().toISOString() };
  await AsyncStorage.setItem(CONNECTION_KEY, JSON.stringify(connection));
  return connection;
}

export async function disconnectWearable() {
  await AsyncStorage.multiRemove([CONNECTION_KEY, SNAPSHOT_KEY]);
}

export async function getStoredSnapshot(): Promise<HealthSnapshot | null> {
  const raw = await AsyncStorage.getItem(SNAPSHOT_KEY);
  return raw ? JSON.parse(raw) : null;
}

export async function storeSnapshot(snapshot: HealthSnapshot) {
  await AsyncStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
}

// Small seeded generator so a given day always produces the same readings.
function seeded(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export async function readSimulatedWearable(): Promise<HealthSnapshot> {
  const end = new Date();
  const start = new Date(end); start.setHours(0, 0, 0, 0);
  const sleepStart = new Date(end.getTime() - 24 * 60 * 60 * 1000);
  const rand = seeded(start.getFullYear() * 1000 + start.getMonth() * 40 + start.getDate());

  const sleep = Math.round(330 + rand() * 150);              // 5h30m to 8h
  const restingHeartRate = Math.round(55 + rand() * 9 + (sleep < 390 ? 3 : 0));
  const dailyTotal = 7000 + rand() * 5000;
  // Steps build up between 7 AM and 10 PM, with a little jitter per sync.
  const hours = end.getHours() + end.getMinutes() / 60;
  const progress = Math.min(1, Math.max(0, (hours - 7) / 15));
  const steps = Math.round(dailyTotal * progress + (progress > 0 ? Math.random() * 40 : 0));

  return {
    provider: Platform.OS === 'android' ? 'health-connect' : 'apple-health',
    syncedAt: end.toISOString(), dayStart: start.toISOString(), sleepWindowStart: sleepStart.toISOString(),
    steps, stepSource: wearableModel, restingHeartRate, sleepMinutes: sleep, sources: [wearableModel],
  };
}

/** Scores shown on the Vitals screen, derived from a snapshot. */
export function scores(snapshot: HealthSnapshot) {
  const sleep = snapshot.sleepMinutes ?? 0;
  const hr = snapshot.restingHeartRate ?? 60;
  const sleepScore = Math.max(30, Math.min(97, Math.round(35 + (sleep - 300) / 180 * 55)));
  const bodyBattery = Math.max(15, Math.min(95, Math.round(sleepScore * 0.9 - (hr - 58) * 2.5 + 8)));
  return { sleepScore, bodyBattery, baselineHr: 58 };
}
