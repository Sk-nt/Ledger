import type { ComponentProps } from 'react';
import Markdown, { type ExtraProps } from 'react-markdown';
import remarkGfm from 'remark-gfm';

/** メモ内のリンクは別タブで開く（アプリの画面を離れないように） */
function MarkdownLink({ href, children }: ComponentProps<'a'> & ExtraProps) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

const REMARK_PLUGINS = [remarkGfm];
const COMPONENTS = { a: MarkdownLink };

/**
 * メモの Markdown を表示する。Markdown の変換は大きいので、このファイルは
 * プレビューを初めて出すときに読み込む（見るだけの表示から lazy で使う）
 */
export default function MarkdownPreview({ source }: { source: string }) {
  return (
    <Markdown remarkPlugins={REMARK_PLUGINS} components={COMPONENTS}>
      {source}
    </Markdown>
  );
}
