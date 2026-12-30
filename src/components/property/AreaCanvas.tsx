import { useState } from "react";
import { DistrictMap, BoundaryCredits } from "@/components/home/DistrictMap";
import "@/components/home/atlas.css";
export default function AreaCanvas({ city, district }: { city: string; district: string }) {
  const [view, set] = useState({ zoom: 1, x: 0, y: 0 });
  return (
    <>
      <div className="atlas av-local">
        <DistrictMap
          local
          city={city}
          district={district}
          view={view}
          update={(v) => set((old) => ({ ...old, ...v }))}
          choose={() => {}}
          open={() => {}}
          prices={{}}
          price=""
          kind=""
          period=""
          kinds={[]}
          setKind={() => {}}
        />
      </div>
      <BoundaryCredits />
    </>
  );
}
