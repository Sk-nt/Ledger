import { isLinked } from '../../sync/session';

/** 今のデータを入れ替える前に伝えること（バックアップの読み込みと、控えに戻すときで共通） */
export function ReplaceWarning() {
  return (
    <>
      <p className="font-medium text-ink">今のデータはすべて、この内容に置き換わります。</p>
      {isLinked() && (
        <p className="font-medium text-ink">
          ログインしているので、クラウドと、ほかの端末の Ledger も同じ内容に変わります。
        </p>
      )}
      <p>今のデータも控えに残すので、あとで戻せます。</p>
    </>
  );
}
