import { useState, type SubmitEvent } from 'react';
import { Button } from '../../../components/ui/Button';
import { normalizeUrl, suggestLinkTitle } from '../../../domain/linkCard';
import { useEvents } from '../../../state/liveData';
import { copiedLink } from './copiedLink';

const INPUT_CLASS =
  'min-h-9 w-full rounded-md border border-line bg-paper-raised px-3 text-sm text-ink';

export interface LinkValue {
  href: string;
  title: string;
}

/** リンクのカードの URL とタイトルの欄。タイトルは URL から自動で入り、書き換えもできる */
export function LinkForm({
  initialUrl,
  initialTitle = null,
  submitLabel,
  onSubmit,
  onRemove,
}: {
  initialUrl: string;
  /** null なら自動で付ける */
  initialTitle?: string | null;
  submitLabel: string;
  onSubmit: (link: LinkValue) => void;
  onRemove?: () => void;
}) {
  const events = useEvents();
  const [url, setUrl] = useState(initialUrl);
  // 自分で書いたタイトル（まだなら null で、自動のタイトルを出す）
  const [typed, setTyped] = useState(initialTitle);
  const [copied, setCopied] = useState<LinkValue | null>(null);
  const [invalid, setInvalid] = useState(false);

  const href = normalizeUrl(url);
  const suggested =
    href === null
      ? ''
      : copied?.href === href
        ? copied.title
        : suggestLinkTitle(href, events.status === 'ready' ? events.data : []);

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (href === null) {
      setInvalid(true);
      return;
    }
    const title = (typed ?? '').trim();
    onSubmit({ href, title: title === '' ? suggested : title });
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3">
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-ink-muted">URL</span>
        <input
          type="url"
          inputMode="url"
          autoFocus
          autoComplete="off"
          placeholder="https://"
          value={url}
          aria-invalid={invalid}
          onPaste={(event) => {
            setCopied(copiedLink(event.clipboardData.getData('text/html')));
          }}
          onChange={(event) => {
            setUrl(event.target.value);
            setInvalid(false);
          }}
          className={INPUT_CLASS}
        />
      </label>
      {invalid && (
        <p role="alert" className="text-sm text-red-800">
          URL を確かめてください
        </p>
      )}
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-ink-muted">タイトル</span>
        <input
          autoComplete="off"
          value={typed ?? suggested}
          onChange={(event) => {
            setTyped(event.target.value);
          }}
          className={INPUT_CLASS}
        />
      </label>
      <div className="flex items-center gap-2">
        {onRemove && (
          <Button variant="ghost" className="hover:text-red-700" onClick={onRemove}>
            削除
          </Button>
        )}
        <Button type="submit" variant="primary" className="ml-auto">
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
