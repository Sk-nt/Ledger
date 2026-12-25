import type { SyncState } from './session';

export interface SyncNoticeText {
  text: string;
  /** 設定の「アカウント」で、何かを選んだり直したりできるとき、そこへの案内 */
  link: string | null;
}

/** どの画面にも出す同期の知らせ。困ったことがなければ null（ふだんは何も出さない） */
export function syncNoticeOf({
  status,
  user,
  problem,
  asking,
}: Pick<SyncState, 'status' | 'user' | 'problem' | 'asking'>): SyncNoticeText | null {
  if (user === null) return null;
  if (asking) {
    return {
      text: '同期を始める前に、この端末とクラウドのどちらのデータを残すかを選んでください。',
      link: '選ぶ',
    };
  }
  if (problem === null) return null;
  if (status === 'offline') return { text: problem, link: null };
  if (status === 'error') return { text: problem, link: '設定を開く' };
  return null;
}
