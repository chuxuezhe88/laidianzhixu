import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from '../tools/lib/appvm.mjs';

const manifest = fs.readFileSync(
  path.join(ROOT_DIR, 'native/android/app/src/main/AndroidManifest.xml'),
  'utf8'
);
const alarm = fs.readFileSync(
  path.join(ROOT_DIR, 'native/android/app/src/main/java/com/xiren/worklife/ReminderAlarm.kt'),
  'utf8'
);
const receiver = fs.readFileSync(
  path.join(ROOT_DIR, 'native/android/app/src/main/java/com/xiren/worklife/ReminderTimeChangeReceiver.kt'),
  'utf8'
);

test('manifest registers time change receiver for TIME_SET/TIMEZONE_CHANGED', () => {
  assert.ok(manifest.includes('ReminderTimeChangeReceiver'));
  assert.ok(manifest.includes('android.intent.action.TIME_SET'));
  assert.ok(manifest.includes('android.intent.action.TIMEZONE_CHANGED'));
  assert.ok(manifest.includes('android.intent.action.DATE_CHANGED'));
  assert.ok(manifest.includes('WidgetNightReceiver'));
});

test('time change handler reschedules and catches up after 09:00', () => {
  assert.ok(receiver.includes('ReminderAlarm.onTimeChanged'));
  assert.ok(receiver.includes('WidgetRefresh.request'));
  assert.ok(alarm.includes('fun onTimeChanged'));
  assert.ok(alarm.includes('Calendar.HOUR_OF_DAY') && alarm.includes('>= 9'));
  assert.ok(alarm.includes('postFromSnapshot(app, json)'));
  assert.ok(alarm.includes('scheduleNext(app)'));
});
