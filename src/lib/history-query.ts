import lock from "@/data/history-lock.json";
export type Stats = [count: number, median: number, weighted: number, total: number];
type CityData = Record<string, Record<string, Record<string, Stats>>>;
const chunks = import.meta.glob<string>("../data/history/*.json", {
  query: "?raw",
  import: "default",
});
export function historyQuery(city: string) {
  return {
    queryKey: ["history", city, lock.cutoff],

    staleTime: Infinity,
    retry: 1,
    gcTime: 300000,
    queryFn: async (): Promise<CityData> => {
      const code = Object.entries(lock.cities).find(([, name]) => name === city)?.[0];
      const load = chunks["../data/history/" + code + ".json"];
      if (!load) throw Error("缺少縣市資料");
      return JSON.parse(await load()) as CityData;
    },
  };
}
