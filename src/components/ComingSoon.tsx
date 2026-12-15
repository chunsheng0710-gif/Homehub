import { Link } from "@tanstack/react-router";

export function ComingSoon({ title }: { title: string }) {
  return (
    <section className="mx-auto max-w-xl px-5 py-24 text-center">
      <p className="text-xs font-semibold tracking-[0.2em] text-sky-deep">即將推出</p>
      <h1 className="mt-2 text-3xl font-bold text-primary">{title}</h1>
      <p className="mt-3 text-muted-foreground">此頁面將在下一階段建置，目前尚未開放。</p>
      <Link
        to="/"
        className="mt-8 inline-flex rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground"
      >
        回到首頁
      </Link>
    </section>
  );
}
