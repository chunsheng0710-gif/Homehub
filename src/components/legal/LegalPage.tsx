import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="mx-auto max-w-3xl space-y-6 px-5 py-10 leading-7">
      <header className="space-y-3">
        <p className="text-sm font-semibold text-primary">ARELVONI 寓序里｜Beta 文件</p>
        <h1 className="text-3xl font-bold text-primary">{title}</h1>
        <p role="status" className="rounded-lg border bg-secondary p-4 text-sm">
          審核草案 v0.1（2026-12-20）。法定營運主體、公開客服及個資權利受理管道尚待確認；
          本版僅供上線前驗收，不是已生效的正式條款。
        </p>
      </header>
      {children}
      <nav aria-label="政策文件" className="flex flex-wrap gap-4 text-sm underline">
        <Link to="/privacy">隱私權政策</Link>
        <Link to="/terms">服務條款</Link>
        <Link to="/listing-rules">房仲刊登規範</Link>
      </nav>
    </article>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2 break-words">
      <h2 className="text-xl font-semibold text-primary">{title}</h2>
      <div className="space-y-3 text-sm text-foreground">{children}</div>
    </section>
  );
}
