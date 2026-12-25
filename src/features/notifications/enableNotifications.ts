import { setReminderPrefs } from '../../state/reminderPrefs';
import { notificationsSupported } from './notify';

export type NotificationState = NotificationPermission | 'unsupported';

/** 通知の許可の今の状態 */
export function notificationState(): NotificationState {
  return notificationsSupported() ? Notification.permission : 'unsupported';
}

/**
 * この端末の通知をオンにする。まだ決めていなければブラウザの許可を聞くので、ボタンを押したときにだけ呼ぶ
 * （自動で聞くと、とっさに止められて、あとから戻すのが難しい）。聞いたあとの状態を返す
 */
export async function enableNotifications(): Promise<NotificationState> {
  if (!notificationsSupported()) return 'unsupported';
  const result =
    Notification.permission === 'default'
      ? await Notification.requestPermission()
      : Notification.permission;
  setReminderPrefs({ enabled: result === 'granted' });
  return result;
}
