import type { ReactNode } from "react";

export function PropertyInfoSection({
  title,
  facts,
  children,
}: {
  title: string;
  facts?: [string, string][];
  children?: ReactNode;
}) {
  return (
    <section className="av-surface min-w-0 p-5 sm:p-6" aria-label={title}>
      <h2 className="text-xl font-semibold tracking-tight text-primary">{title}</h2>
      {facts && (
        <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3">
          {facts.map(([label, value]) => (
            <div
              key={label}
              className="min-w-0 bg-card p-4 [&:last-child:nth-child(odd)]:col-span-2"
            >
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="mt-1 break-words text-base font-semibold leading-relaxed text-foreground">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </section>
  );
}
