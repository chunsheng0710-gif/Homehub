// Fixture-only data: no real accounts, messages, addresses or production requests.
export const fixtureOwner = "10000000-0000-4000-8000-000000000001";
export const fixtureOther = "10000000-0000-4000-8000-000000000002";
export const fixtureSession = { active: fixtureOwner };
export const taipeiToday = () => "2026-12-31";
const listingA = "20000000-0000-4000-8000-000000000001";
const listingB = "20000000-0000-4000-8000-000000000002";
const inventory = [
  {
    id: listingA,
    title: "隔離測試公開物件",
    status: "published",
    transaction_type: "sale",
    price_twd: 8200000,
    area_ping: 32,
    updated_at: "2026-12-31T05:00:00Z",
    photoCount: 3,
    visible: true,
  },
  {
    id: listingB,
    title: "隔離測試出租草稿",
    status: "draft",
    transaction_type: "rent",
    price_twd: 20000,
    area_ping: 12,
    updated_at: "2026-12-30T05:00:00Z",
    photoCount: 0,
    visible: false,
  },
];
const guard = (expectedOwner?: string) => {
  if (fixtureSession.active !== fixtureOwner || (expectedOwner && expectedOwner !== fixtureOwner))
    throw new Error("Fixture unauthorized");
};
export async function getListingDashboard({ data }: { data: { status: string; page: number } }) {
  guard();
  return {
    ownerId: fixtureOwner,
    counts: { draft: 1, published: 1, unlisted: 0 },
    allowance: { active: true, limit: 15, remaining: 14, daysRemaining: 1 },
    benefit: null,
    rows: inventory.filter((row) => data.status === "all" || data.status === row.status),
  };
}
export async function getWorkbenchReviews({
  data,
}: {
  data: { expectedOwner: string; ids: string[] };
}) {
  guard(data.expectedOwner);
  return {
    ownerId: fixtureOwner,
    reviews: data.ids.map((id) => ({
      id,
      state: id === listingA ? "approved" : "returned",
      valid: id === listingA,
      mandateEnd: id === listingA ? "2027-01-08" : null,
    })),
  };
}
export async function getInquiries({ data }: { data: { expectedOwner: string; scope: string } }) {
  guard(data.expectedOwner);
  return {
    ownerId: fixtureOwner,
    scope: "agent",
    canChat: true,
    inquiries: [
      {
        id: "30000000-0000-4000-8000-000000000001",
        status: "read",
        listing_visible: true,
        message: "隔離測試詢問",
        created_at: "2026-12-31T01:00:00Z",
        booking: { status: "confirmed", day: "2027-01-01", slot: 0, nextDay: null, nextSlot: null },
      },
      {
        id: "30000000-0000-4000-8000-000000000002",
        status: "withdrawn",
        listing_visible: false,
        message: "WITHDRAWN_MESSAGE_MUST_NOT_RENDER",
        created_at: "2026-12-31T01:00:00Z",
        booking: { status: "cancelled", day: "2027-01-01", slot: 1, nextDay: null, nextSlot: null },
      },
    ],
  };
}
