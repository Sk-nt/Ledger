import { useId, type ReactNode, type Ref } from 'react';

/** Inbox の画面の見出し（件数などの添え書き付き）と、その下の白い面。見出しは面の外に出す（2026-12-25 の依頼） */
export function InboxSection({
  title,
  note,
  headingRef,
  children,
}: {
  title: string;
  note?: string | undefined;
  /** 押した行が消えるとき、フォーカスを見出しへ移すのに使う */
  headingRef?: Ref<HTMLHeadingElement>;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <div className="flex flex-wrap items-baseline gap-x-2.5 px-1 pb-2">
        <h2 ref={headingRef} id={id} tabIndex={-1} className="text-base font-bold text-ink">
          {title}
        </h2>
        {note !== undefined && <span className="text-xs text-ink-muted">{note}</span>}
      </div>
      <div className="@container rounded-xl bg-paper-raised px-4 py-1.5 ring-1 ring-line">
        {children}
      </div>
    </section>
  );
}
