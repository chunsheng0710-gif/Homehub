import { randomUUID } from "node:crypto";

const cards = new Map();
const clients = new Map();
const verified = new Map();

export function resetAgentPro() {
  cards.clear();
  clients.clear();
  verified.clear();
}

export async function agentProMock(req, url, send, res, context) {
  const { id, founder, authorizedFounder, agentIds, suspended, listingFixture } = context;
  const path = url.pathname;
  const name = path.split("/").at(-1);
  const isRpc = path.startsWith("/rest/v1/rpc/");
  const allowedRpc = ["get_agent_pro_card", "set_agent_pro_qualification"];
  const allowedTables = ["agent_pro_cards", "agent_pro_clients"];
  if (!(isRpc ? allowedRpc : allowedTables).includes(name)) return false;
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const input = JSON.parse(raw || "{}");
  const eligible = (actor) => listingFixture && agentIds.includes(actor) && !suspended.has(actor);
  if (name === "get_agent_pro_card") {
    const card = [...cards.values()].find((row) => row.card_id === input._card);
    const visible =
      card?.opted_in &&
      eligible(card.owner_id) &&
      Date.parse(verified.get(card.owner_id)) > Date.now();
    send(
      200,
      visible
        ? {
            cardId: card.card_id,
            publicName: card.public_name,
            bio: card.bio,
            brokerageName: "CI synthetic brokerage",
            listings: [],
          }
        : null,
    );
    return true;
  }
  if (name === "set_agent_pro_qualification") {
    if (!id || id !== founder || id !== authorizedFounder || input._expected !== id) {
      send(403, { message: "founder MFA required" });
    } else if (!eligible(input._target) || !input._reason?.trim()) {
      send(400, { message: "invalid qualification" });
    } else {
      if (input._valid_until === null) verified.delete(input._target);
      else verified.set(input._target, input._valid_until);
      send(200, true);
    }
    return true;
  }
  if (!eligible(id)) {
    send(403, { message: "approved agent required" });
    return true;
  }
  const cardTable = name === "agent_pro_cards";
  const store = cardTable ? cards : clients;
  const fields = cardTable
    ? ["public_name", "bio", "opted_in", "show_listings"]
    : ["client_label", "needs", "stage", "follow_up_on", "notes"];
  let own = [...store.values()].filter((row) => row.owner_id === id);
  for (const key of ["owner_id", "id", "card_id"]) {
    const filter = url.searchParams.get(key);
    if (filter?.startsWith("eq.")) own = own.filter((row) => row[key] === filter.slice(3));
  }
  function result(list) {
    const total = list.length;
    res.setHeader("Content-Range", total ? "0-" + (total - 1) + "/" + total : "*/0");
    if ((req.headers.accept || "").includes("vnd.pgrst.object")) {
      send(
        total === 1 ? 200 : 406,
        total === 1 ? list[0] : { code: "PGRST116", details: "The result contains 0 rows" },
      );
    } else send(200, list);
  }
  if (req.method === "GET" || req.method === "HEAD") {
    result(own);
    return true;
  }
  if (req.method === "DELETE") {
    for (const row of own) store.delete(cardTable ? row.owner_id : row.id);
    result(own);
    return true;
  }
  if (!["POST", "PATCH"].includes(req.method)) {
    send(405, { message: "unsupported" });
    return true;
  }
  const permitted = [
    ...fields,
    ...(!cardTable && req.method === "POST" ? ["consent_confirmed"] : []),
  ];
  if (Object.keys(input).some((key) => !permitted.includes(key))) {
    send(403, { message: "protected field" });
    return true;
  }
  if (req.method === "POST") {
    if ((cardTable && cards.has(id)) || (!cardTable && input.consent_confirmed !== true)) {
      send(400, { message: "consent or unique constraint" });
      return true;
    }
    const now = new Date().toISOString();
    const row = cardTable
      ? {
          owner_id: id,
          card_id: randomUUID(),
          ...input,
          consent_at: input.opted_in ? now : null,
        }
      : { owner_id: id, id: randomUUID(), ...input, consent_at: now, created_at: now };
    store.set(cardTable ? id : row.id, row);
    result([row]);
    return true;
  }
  for (const row of own) {
    Object.assign(row, input);
    if (cardTable) row.consent_at = row.opted_in ? new Date().toISOString() : null;
  }
  result(own);
  return true;
}
