import { useId, type ReactNode, type Ref } from 'react';

/** Inbox の画面の白い面（見出しと、件数などの添え書き） */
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
    <section
      aria-labelledby={id}
      className="@container rounded-xl bg-paper-raised px-4 pt-2.5 pb-1.5 ring-1 ring-line"
    >
      <div className="flex flex-wrap items-baseline gap-x-2.5 pb-1">
        <h2 ref={headingRef} id={id} tabIndex={-1} className="text-base font-bold text-ink">
          {title}
        </h2>
        {note !== undefined && <span className="text-xs text-ink-muted">{note}</span>}
      </div>
      {children}
    </section>
  );
}
