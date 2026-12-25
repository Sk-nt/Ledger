import { useState } from 'react';
import { BellIcon as Bell } from '../../components/icons';
import { Button } from '../../components/ui/Button';
import { useReminderPrefs } from '../../state/reminderPrefs';
import { showToast } from '../../state/toastStore';
import { enableNotifications, notificationState } from './enableNotifications';

/**
 * リマインドを選んだのに、この端末の通知が切れているときの案内（2026-12-25 の依頼）。
 * その場でオンにできる。オンになっていれば何も出さない
 */
export function NotificationPrompt() {
  const { enabled } = useReminderPrefs();
  const [permission, setPermission] = useState(notificationState);
  if (enabled && permission === 'granted') return null;

  if (permission === 'unsupported') {
    return (
      <p className="text-xs text-ink-muted">このブラウザは通知に対応していないので、届きません。</p>
    );
  }
  if (permission === 'denied') {
    return (
      <p className="text-xs text-ink-muted">
        ブラウザの設定で、このサイトの通知が止められています。アドレス欄の左のマークから「通知」を許可すると届きます。
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-xs text-ink">この端末は、まだ通知が切れています。</p>
      <Button
        onClick={() => {
          void enableNotifications().then((result) => {
            setPermission(result);
            if (result === 'granted') showToast({ message: 'この端末の通知をオンにしました' });
          });
        }}
        className="w-full"
      >
        <Bell aria-hidden="true" className="size-4" />
        通知をオンにする
      </Button>
    </div>
  );
}
