import { adLines } from "@/lib/ad-credit";
export function AdCredit({ credit }: { credit: unknown }) {
  const lines = adLines(credit);
  return (
    <aside
      aria-label="經紀業與服務人員"
      className="my-3 min-w-0 rounded-xl bg-secondary p-3 text-sm leading-relaxed [overflow-wrap:anywhere]"
    >
      {lines ? (
        <>
          <strong>
            {lines[0]} · {lines[1]}
          </strong>
          {lines.slice(2).map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </>
      ) : (
        <p>經紀業及人員證照資料待補正，暫停產生分享廣告。</p>
      )}
    </aside>
  );
}
