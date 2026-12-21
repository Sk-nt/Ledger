import { useState } from 'react';
import { BellIcon as Bell } from '../../components/icons';
import { Button } from '../../components/ui/Button';
import { REMINDER_LEAD_OPTIONS, type ReminderLead } from '../../domain/reminders';
import { setReminderPrefs, useReminderPrefs } from '../../state/reminderPrefs';
import { showToast } from '../../state/toastStore';
import { notificationsSupported, showNotification } from '../notifications/notify';

const FIELD_CLASS = 'min-h-9 rounded border border-line bg-paper-raised px-2 text-sm text-ink';

function leadText(minutes: ReminderLead): string {
  if (minutes === 0) return '時間ちょうど';
  return minutes >= 60 ? `${String(minutes / 60)} 時間前` : `${String(minutes)} 分前`;
}

/** 通知の許可の今の状態（ボタンを押したあとに読み直す） */
function currentPermission(): NotificationPermission | 'unsupported' {
  return notificationsSupported() ? Notification.permission : 'unsupported';
}

/**
 * 通知（2026-12-18 の依頼）。Ledger を開いている間だけ、予定の開始・タスクの期限を端末の通知で知らせる
 */
export function NotificationSettings() {
  const prefs = useReminderPrefs();
  const [permission, setPermission] = useState(currentPermission);

  async function turnOn(on: boolean) {
    if (!on) {
      setReminderPrefs({ enabled: false });
      return;
    }
    if (!notificationsSupported()) return;
    const result =
      Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission;
    setPermission(result);
    setReminderPrefs({ enabled: result === 'granted' });
  }

  return (
    <div className="space-y-5 text-sm">
      <p className="text-ink-muted">
        Ledger
        を開いている間（裏のタブ・アプリとして開いているときも）、予定の始まりとタスクの期限を、この端末の通知でお知らせします。閉じている間は届きません。
      </p>

      {permission === 'unsupported' ? (
        <p role="status" className="text-ink">
          このブラウザは通知に対応していません。
        </p>
      ) : (
        <>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={prefs.enabled && permission === 'granted'}
              onChange={(event) => {
                void turnOn(event.target.checked);
              }}
              className="size-4 accent-ai"
            />
            通知を使う
          </label>
          {permission === 'denied' && (
            <p role="status" className="text-ink">
              ブラウザの設定で、このサイトの通知が止められています。アドレス欄の左の鍵のマークなどから「通知」を許可してから、もう一度オンにしてください。
            </p>
          )}

          <fieldset
            disabled={!prefs.enabled || permission !== 'granted'}
            className="space-y-4 disabled:opacity-60"
          >
            <legend className="sr-only">通知の内容</legend>
            <div className="space-y-2">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={prefs.events}
                  onChange={(event) => {
                    setReminderPrefs({ events: event.target.checked });
                  }}
                  className="size-4 accent-ai"
                />
                予定の始まりを知らせる
              </label>
              {/* タスクはタスクごとに選んだリマインドだけで知らせる（2026-12-21 の依頼で切り替えをなくした） */}
              <p className="text-ink-muted">
                タスクは、タスクごとに選んだリマインドで知らせます（終わったタスクは知らせません）
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="reminder-lead" className="text-ink">
                時刻のある予定・期限は
              </label>
              <select
                id="reminder-lead"
                value={prefs.leadMinutes}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  const lead = REMINDER_LEAD_OPTIONS.find((option) => option === value);
                  if (lead !== undefined) setReminderPrefs({ leadMinutes: lead });
                }}
                className={FIELD_CLASS}
              >
                {REMINDER_LEAD_OPTIONS.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {leadText(minutes)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="reminder-all-day" className="text-ink">
                終日の予定・時刻のない期限は、その日の
              </label>
              <input
                id="reminder-all-day"
                type="time"
                value={prefs.allDayTime}
                onChange={(event) => {
                  if (/^\d{2}:\d{2}$/.test(event.target.value)) {
                    setReminderPrefs({ allDayTime: event.target.value });
                  }
                }}
                className={FIELD_CLASS}
              />
            </div>

            <Button
              onClick={() => {
                showNotification({
                  title: 'Ledger の通知',
                  body: 'このように予定とタスクをお知らせします',
                  tag: 'ledger-test',
                  path: '/settings/notifications',
                })
                  .then(() => {
                    showToast({ message: '試しの通知を出しました' });
                  })
                  .catch(() => {
                    showToast({ message: '通知を出せませんでした' });
                  });
              }}
            >
              <Bell aria-hidden="true" className="size-4" />
              試しに通知する
            </Button>
          </fieldset>
        </>
      )}

      <p className="text-xs text-ink-muted">
        この端末だけの設定です（バックアップには含まれません）。
      </p>
    </div>
  );
}
