const RELOADED_AT_KEY = 'ledger:reloaded-for-update';
/** この間にもう一度失敗したら、読み直しても直らないとみなして、エラーを出す */
const RETRY_AFTER_MS = 60_000;

/**
 * 画面の部品を読み込む。開いている間に新しい版が公開されると、前の版の部品はもうないことがあるので、
 * 読み込めなければ 1 回だけページごと読み直す（アドレスは変わっているので、開こうとした画面が出る）。
 * オフラインのときは読み直しても同じなので、そのままエラーにする
 */
export async function loadOrReload<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error: unknown) {
    const reloadedAt = Number(sessionStorage.getItem(RELOADED_AT_KEY) ?? 0);
    if (!navigator.onLine || Date.now() - reloadedAt < RETRY_AFTER_MS) throw error;
    sessionStorage.setItem(RELOADED_AT_KEY, String(Date.now()));
    window.location.reload();
    // 読み直しが始まるまで、エラーではなく「読み込み中」のままにする
    return new Promise<never>(() => undefined);
  }
}
