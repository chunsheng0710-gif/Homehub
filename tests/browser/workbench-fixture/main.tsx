import { useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { OwnerPreparation } from "../../../src/components/owner-tools/OwnerPreparation";
import { AgentWorkbench } from "../../../src/components/agent-workbench/AgentWorkbench";
import { fixtureOwner, fixtureOther, fixtureSession } from "./mock-data";
import "../../../src/styles.css";
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
function Fixture() {
  const [owner, setOwner] = useState(fixtureOwner);
  const [managed, setManaged] = useState("");
  return (
    <QueryClientProvider client={client}>
      <OwnerPreparation />
      <div className="mx-auto max-w-4xl px-4 py-6">
        <button
          type="button"
          onClick={() => {
            const next = owner === fixtureOwner ? fixtureOther : fixtureOwner;
            fixtureSession.active = next;
            client.clear();
            setOwner(next);
            setManaged("");
          }}
        >
          切換隔離模擬帳號
        </button>
        <p role="status">{managed && "已定位隔離物件 " + managed}</p>
        <AgentWorkbench key={owner} userId={owner} openListing={setManaged} />
      </div>
    </QueryClientProvider>
  );
}
createRoot(document.getElementById("root")!).render(<Fixture />);
