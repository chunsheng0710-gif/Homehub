import { describe, expect, it } from "vitest";
import { agentCardUrl, cardFields, clientAction, publicCard, taipeiToday } from "@/lib/agent-pro";

const id = "12345678-1234-4234-8234-000000000001";
const fields = {
  client_label: "Synthetic",
  needs: "",
  stage: "new",
  follow_up_on: "2026-12-31",
  notes: "",
};

describe("Agent Pro validation", () => {
  it("requires consent on create and rejects invalid calendar dates", () => {
    const base = { expectedOwner: id, action: "create", fields };
    expect(clientAction.safeParse({ ...base, consent: true }).success).toBe(true);
    expect(clientAction.safeParse({ ...base, consent: false }).success).toBe(false);
    expect(
      clientAction.safeParse({
        ...base,
        consent: true,
        fields: { ...fields, follow_up_on: "2026-02-30" },
      }).success,
    ).toBe(false);
  });

  it("rejects owner and protected field injection", () => {
    expect(
      clientAction.safeParse({
        expectedOwner: id,
        action: "update",
        id,
        fields: { ...fields, owner_id: id },
      }).success,
    ).toBe(false);
    expect(
      cardFields.safeParse({
        public_name: "Synthetic",
        bio: "",
        opted_in: true,
        show_listings: false,
        verified: true,
      }).success,
    ).toBe(false);
  });

  it("rejects private data in a public card and malformed URLs", () => {
    const card = {
      cardId: id,
      publicName: "Synthetic",
      bio: "",
      brokerageName: "Synthetic",
      listings: [],
    };
    expect(publicCard.safeParse(card).success).toBe(true);
    expect(publicCard.safeParse({ ...card, email: "private@example.test" }).success).toBe(false);
    expect(agentCardUrl(id)).toBe("https://arelvoni.onrender.com/agent?card=" + id);
    expect(() => agentCardUrl("//evil.example")).toThrow();
  });

  it("uses Taiwan time for due dates", () => {
    expect(taipeiToday(new Date("2026-12-21T16:01:00Z"))).toBe("2026-12-22");
  });
});
