/** 1 件ずつ送っても、クラウドに断られた記録がある（大きすぎるノートなど）。ほかの記録は送れている */
export class UnsentError extends Error {
  readonly count: number;
  /** 送れなかった記録のうち 1 件の題名（分からなければ null） */
  readonly title: string | null;

  constructor(count: number, title: string | null) {
    super('unsent');
    this.name = 'UnsentError';
    this.count = count;
    this.title = title;
  }
}

function codeOf(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
}

/** どの記録を送っても断られる問題（1 件ずつ試しても変わらない） */
export function isAccountProblem(error: unknown): boolean {
  const code = codeOf(error);
  return code.includes('permission-denied') || code.includes('unauthenticated');
}

export const OFFLINE_TEXT =
  'クラウドにつながっていません。このまま使えます（変えた分は、つながったら送ります）。';

/** 同期の問題を、画面に出す文にする */
export function describeProblem(error: unknown): string {
  if (error instanceof UnsentError) {
    const count = `${String(error.count)} 件`;
    const name = error.title === null ? count : `「${error.title}」`;
    const what = error.title !== null && error.count > 1 ? `${name}など ${count}` : name;
    return `${what}をクラウドへ送れません。写真などが大きすぎるかもしれません。この端末には残っています。`;
  }
  const code = codeOf(error);
  if (code.includes('permission-denied')) {
    return 'クラウドへの書き込みが許可されていません（Firebase のセキュリティルールを確認してください）。';
  }
  if (code.includes('popup-closed-by-user') || code.includes('cancelled-popup-request')) {
    return 'ログインを取りやめました。';
  }
  if (code.includes('unauthorized-domain')) {
    return 'このアドレスからのログインが許可されていません（Firebase の承認済みドメインを確認してください）。';
  }
  return '同期できませんでした。しばらくしてからもう一度お試しください。';
}
