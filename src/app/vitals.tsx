import HealthConnection from '@/components/health-connection';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Page, s, serif, ink, blue } from '@/components/mise';
import type { HealthSnapshot } from '@/lib/health-data';
import { scores } from '@/lib/wearable';

type Reading = [label: string, value: string, unit: string, status: string, note: string, progress: number, flag: boolean];

function readingsFor(snap: HealthSnapshot): Reading[] {
  const { sleepScore, bodyBattery, baselineHr } = scores(snap);
  const sleep = snap.sleepMinutes ?? 0;
  const hr = Math.round(snap.restingHeartRate ?? baselineHr);
  const steps = snap.steps ?? 0;
  const diff = hr - baselineHr;
  return [
    ['☾ SLEEP SCORE', String(sleepScore), '/100', sleepScore < 60 ? 'Low' : sleepScore < 80 ? 'Fair' : 'Good', `${Math.floor(sleep/60)}h ${sleep%60}m asleep`, sleepScore, sleepScore < 60],
    ['♡ RESTING HR', String(hr), 'bpm', diff > 3 ? 'Above baseline' : diff < -2 ? 'Below baseline' : 'Near baseline', `${diff >= 0 ? '+' : ''}${diff} vs your ${baselineHr}`, Math.min(100, Math.round(hr / 80 * 100)), diff > 3],
    ['⌁ STEPS', steps.toLocaleString(), 'today', steps >= 8000 ? 'Goal reached' : 'Goal 8,000', `${Math.max(0, 8000 - steps).toLocaleString()} to go`, Math.min(100, Math.round(steps / 80)), false],
    ['▱ BODY BATTERY', String(bodyBattery), '/100', bodyBattery < 45 ? 'Depleted' : bodyBattery < 70 ? 'Moderate' : 'Charged', 'Recovery estimate', bodyBattery, bodyBattery < 45],
  ];
}

export default function Vitals() {
  const [snapshot, setSnapshot] = useState<HealthSnapshot | null>(null);
  const readings = snapshot ? readingsFor(snapshot) : null;
  const tired = snapshot ? scores(snapshot).sleepScore < 65 : false;
  return <Page>
    <Text style={s.title}>This morning’s{ '\n' }readings</Text>
    <HealthConnection onSnapshot={setSnapshot}/>
    <Text style={s.subtitle}>Your overnight signals, and how they shape the day ahead.</Text>
    {readings ? <>
      <View style={{flexDirection:'row',justifyContent:'space-between',marginTop:8}}><Text style={s.label}>SOURCES · {snapshot!.sources.join(', ').toUpperCase()}</Text><Text style={[s.label,{color:blue,fontSize:9}]}>SYNCED {new Date(snapshot!.syncedAt).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}</Text></View>
      <View style={{borderTopWidth:1,borderTopColor:ink,paddingTop:16,flexDirection:'row',flexWrap:'wrap',gap:16}}>
        {readings.map(([label,value,unit,status,note,progress,flag]) => <View key={label} style={{width:'47%',gap:4}}>
          <Text style={[s.label,{fontSize:9,letterSpacing:0.7}]}>{label}</Text>
          <Text style={{fontFamily:serif,fontSize:31,fontWeight:'700',color:flag?'#C31865':ink}}>{value}<Text style={[s.small,{fontWeight:'400'}]}> {unit}</Text></Text>
          <View style={{height:3,backgroundColor:'#DCD7D4'}}><View style={{height:3,width:`${progress}%`,backgroundColor:flag?'#C31865':ink}}/></View>
          <Text style={[s.small,{color:flag?'#C31865':ink}]}>{status}</Text><Text style={[s.small,{marginTop:-5}]}>{note}</Text>
        </View>)}
      </View>
      <Text style={[s.label,{marginTop:12}]}>WHAT WE’D DO ABOUT IT</Text>
      <View style={s.rule}>
        <Text style={s.heading}>{tired ? '☕  A gentler morning.' : '☀  Ready for the day.'}</Text>
        <Text style={s.body}>{tired ? 'Sleep was shorter than usual last night. The menu starts with an easy breakfast and leaves room for a slower pace.' : 'You slept well and your heart rate is steady. A balanced breakfast with some protein will keep that energy going.'}</Text>
        <Pressable accessibilityRole="button" onPress={() => router.navigate('/explore')} style={{paddingVertical:8}}><Text style={s.link}>Open the breakfast →</Text></Pressable>
      </View>
    </> : <Text style={s.body}>Connect your watch above to see sleep, resting heart rate, steps and recovery.</Text>}
    <Text style={s.small}>MISE is not a medical device. Readings are not a medical assessment.</Text>
  </Page>;
}
