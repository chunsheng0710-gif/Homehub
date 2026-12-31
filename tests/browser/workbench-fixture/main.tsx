import { createRoot } from "react-dom/client";
import { OwnerPreparation } from "../../../src/components/owner-tools/OwnerPreparation";
import { WorkbenchCalendar } from "../../../src/components/agent-workbench/WorkbenchCalendar";
import type { Appointment } from "../../../src/components/agent-workbench/model";
import "../../../src/styles.css";
const entries: Appointment[] = [
  {
    id: "10000000-0000-4000-8000-000000000001",
    status: "read",
    listing_visible: true,
    booking: { status: "confirmed", day: "2027-01-01", slot: 0, nextDay: null, nextSlot: null },
  },
  {
    id: "10000000-0000-4000-8000-000000000002",
    status: "closed",
    listing_visible: false,
    booking: { status: "cancelled", day: "2027-01-01", slot: 1, nextDay: null, nextSlot: null },
  },
];
createRoot(document.getElementById("root")!).render(
  <>
    <OwnerPreparation />
    <div className="mx-auto max-w-4xl px-4 py-6">
      <WorkbenchCalendar entries={entries} today="2026-12-31" />
    </div>
  </>,
);
