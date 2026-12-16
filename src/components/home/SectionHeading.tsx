import type { ReactNode } from "react";

export function SectionHeading({
  eyebrow,
  title,
  action,
}: {
  eyebrow: string;
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="text-xs font-semibold tracking-[0.2em] text-sky-deep">{eyebrow}</p>
        <h2 className="mt-1 text-2xl font-semibold tracking-tight text-primary md:text-3xl">
          {title}
        </h2>
      </div>
      {action}
    </div>
  );
}
