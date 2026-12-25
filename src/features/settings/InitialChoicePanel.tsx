import { Button } from '../../components/ui/Button';
import { answerInitialChoice } from '../../sync/session';

/** 端末とクラウドの両方にデータがあったとき、どちらを残すかを聞く（設定の「アカウント」と最初の画面で使う） */
export function InitialChoicePanel() {
  return (
    <div
      role="group"
      aria-label="どちらのデータを残すか"
      className="space-y-3 rounded-lg border border-line bg-paper-raised p-4"
    >
      <p className="text-sm text-ink">
        この端末とクラウドの両方にデータがあります。どちらを残しますか？残さなかった方は、設定の「バックアップ」の「自動の控え」に残るので、あとで戻せます。
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          onClick={() => {
            answerInitialChoice('useCloud');
          }}
        >
          クラウドのデータを使う
        </Button>
        <Button
          onClick={() => {
            answerInitialChoice('useDevice');
          }}
        >
          この端末のデータでクラウドを置き換える
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            answerInitialChoice('cancel');
          }}
        >
          やめる（ログアウト）
        </Button>
      </div>
    </div>
  );
}
