import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MfaSettings } from "@/components/auth/MfaSettings";

const m = vi.hoisted(() => ({
  getUser: vi.fn(),
  listFactors: vi.fn(),
  getAuthenticatorAssuranceLevel: vi.fn(),
  enroll: vi.fn(),
  challengeAndVerify: vi.fn(),
  unenroll: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getUser: m.getUser, mfa: m } },
}));

let client: QueryClient;
const owner = "member-a";
const factor = { id: "factor-a", status: "verified" };

beforeEach(() => {
  vi.resetAllMocks();
  client = new QueryClient();
  m.getUser.mockResolvedValue({ data: { user: { id: owner } }, error: null });
  m.listFactors.mockResolvedValue({ data: { totp: [], all: [] }, error: null });
  m.getAuthenticatorAssuranceLevel.mockResolvedValue({
    data: { currentLevel: "aal1" },
    error: null,
  });
  m.enroll.mockResolvedValue({
    data: { id: factor.id, totp: { secret: "SYNTHETIC" } },
    error: null,
  });
});

afterEach(() => {
  cleanup();
  client.clear();
});

function open() {
  render(
    <QueryClientProvider client={client}>
      <MfaSettings userId={owner} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "設定雙重驗證" }));
}

describe("MFA settings", () => {
  it("enrolls, rejects an invalid code and removes the setup secret on success", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "綁定驗證器" }));
    expect(await screen.findByText("SYNTHETIC")).toBeInTheDocument();
    const input = screen.getByLabelText("六位數驗證碼");
    const button = screen.getByRole("button", { name: "確認雙重驗證" });
    fireEvent.change(input, { target: { value: "123" } });
    expect(button).toBeDisabled();
    m.challengeAndVerify.mockResolvedValueOnce({ error: new Error("invalid code") });
    fireEvent.change(input, { target: { value: "123456" } });
    fireEvent.click(button);
    await screen.findByText("操作未完成，請確認登入狀態、驗證碼或網路後再試。");
    expect(screen.getByText("SYNTHETIC")).toBeInTheDocument();
    m.challengeAndVerify.mockResolvedValueOnce({ error: null });
    m.listFactors.mockResolvedValue({ data: { totp: [factor], all: [factor] }, error: null });
    m.getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: "aal2" },
      error: null,
    });
    fireEvent.change(input, { target: { value: "654321" } });
    fireEvent.click(button);
    await screen.findByText("目前登入已通過雙重驗證");
    expect(screen.queryByText("SYNTHETIC")).not.toBeInTheDocument();
    expect(m.challengeAndVerify).toHaveBeenLastCalledWith({
      factorId: factor.id,
      code: "654321",
    });
  });

  it("does not offer a new factor before an existing factor is verified", async () => {
    m.listFactors.mockResolvedValue({ data: { totp: [factor], all: [factor] }, error: null });
    open();
    await screen.findByLabelText("六位數驗證碼");
    expect(screen.queryByRole("button", { name: "新增備用驗證器" })).not.toBeInTheDocument();
    expect(m.enroll).not.toHaveBeenCalled();
  });

  it("offers a backup factor only after AAL2", async () => {
    m.listFactors.mockResolvedValue({ data: { totp: [factor], all: [factor] }, error: null });
    m.getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: "aal2" },
      error: null,
    });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "新增備用驗證器" }));
    await waitFor(() => expect(m.enroll).toHaveBeenCalledOnce());
  });

  it("removes an abandoned unverified first factor before enrolling a fresh one", async () => {
    const abandoned = { id: "old-factor", status: "unverified", factor_type: "totp" };
    m.listFactors.mockResolvedValue({ data: { totp: [], all: [abandoned] }, error: null });
    m.unenroll.mockResolvedValue({ error: null });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "綁定驗證器" }));
    await screen.findByText("SYNTHETIC");
    expect(m.unenroll).toHaveBeenCalledTimes(1);
    expect(m.unenroll).toHaveBeenCalledWith({ factorId: abandoned.id });
    expect(m.enroll).toHaveBeenCalledWith({
      factorType: "totp",
      friendlyName: expect.stringMatching(/^HOMEHUB /),
    });
    const removalOrder = m.unenroll.mock.invocationCallOrder[0];
    const enrollmentOrder = m.enroll.mock.invocationCallOrder[0];
    if (removalOrder === undefined || enrollmentOrder === undefined) {
      throw new Error("Expected both MFA operations");
    }
    expect(removalOrder).toBeLessThan(enrollmentOrder);
  });

  it("never cleans up factors during AAL2 backup enrollment", async () => {
    const abandoned = { id: "old-factor", status: "unverified", factor_type: "totp" };
    m.listFactors.mockResolvedValue({
      data: { totp: [factor], all: [factor, abandoned] },
      error: null,
    });
    m.getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: "aal2" },
      error: null,
    });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "新增備用驗證器" }));
    await screen.findByText("SYNTHETIC");
    expect(m.unenroll).not.toHaveBeenCalled();
  });

  it("stops enrollment when abandoned factor cleanup fails", async () => {
    const abandoned = { id: "old-factor", status: "unverified", factor_type: "totp" };
    m.listFactors.mockResolvedValue({ data: { totp: [], all: [abandoned] }, error: null });
    m.unenroll.mockResolvedValue({ error: new Error("cleanup failed") });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "綁定驗證器" }));
    await screen.findByText("操作未完成，請確認登入狀態、驗證碼或網路後再試。");
    expect(m.enroll).not.toHaveBeenCalled();
  });

  it("denies a mismatched account before accessing factors", async () => {
    m.getUser.mockResolvedValue({ data: { user: { id: "member-b" } }, error: null });
    open();
    await screen.findByText("操作未完成，請確認登入狀態、驗證碼或網路後再試。");
    expect(m.listFactors).not.toHaveBeenCalled();
    expect(m.enroll).not.toHaveBeenCalled();
  });
});
