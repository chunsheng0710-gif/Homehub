import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ListingPhotos } from "./ListingPhotos";

const { upload, prepare, remove, read, reorder } = vi.hoisted(() => ({
  upload: vi.fn(),
  prepare: vi.fn(),
  remove: vi.fn(),
  read: vi.fn(),
  reorder: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/listing-photo.functions", () => ({
  getPhotos: read.mockResolvedValue({ ownerId: "owner", photos: [], canUpload: true }),
  uploadPhoto: upload,
  deletePhoto: remove,
  reorderPhotos: reorder,
}));
vi.mock("@/lib/listing-photo", () => ({
  MOBILE_PHOTO_ACCEPT: "image/jpeg,image/png,image/webp",
  photoIssue: () => "圖片解碼失敗",
  preparePhoto: prepare,
}));

it("uses only processed bytes, stops on ambiguous upload and refreshes the declaration version", async () => {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const busy = vi.fn();
  const original = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = vi.fn();
  const view = render(
    <QueryClientProvider client={client}>
      <ListingPhotos userId="owner" listingId="listing" onBusy={busy} />
    </QueryClientProvider>,
  );
  try {
    const input = await view.findByLabelText("從相簿選取");
    const file = new File(["original"], "private.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: Array(31).fill(file) } });
    expect(prepare).not.toHaveBeenCalled();
    prepare.mockRejectedValueOnce(new Error());
    fireEvent.change(input, { target: { files: [file] } });
    await view.findByText(/第 1 張無法處理。圖片解碼失敗/);
    await waitFor(() => expect(busy).toHaveBeenLastCalledWith(false));
    expect(upload).not.toHaveBeenCalled();
    prepare.mockReset();
    prepare.mockResolvedValue(new Blob(["clean"], { type: "image/jpeg" }));
    upload.mockResolvedValueOnce({ ownerId: "owner" }).mockRejectedValueOnce(new Error());
    fireEvent.change(input, { target: { files: [file, file, file] } });
    await view.findByText(/第 2 張未能確認/);
    await waitFor(() => expect(busy).toHaveBeenLastCalledWith(false));
    expect(prepare).toHaveBeenCalledTimes(2);
    expect(upload).toHaveBeenCalledTimes(2);
    expect(view.getByRole("progressbar", { name: "本批已確認上傳" })).toHaveAttribute("value", "1");
    expect(view.getByRole("progressbar", { name: "本批已確認上傳" })).toHaveAttribute("max", "3");
    const data: FormData = upload.mock.calls[0]![0].data;
    expect(data.get("expectedOwner")).toBe("owner");
    expect(data.get("listingId")).toBe("listing");
    expect((data.get("photo") as File).name).toBe("photo.jpg");
    expect((data.get("photo") as File).size).toBe(5);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["private", "owner", "listing-dashboard"],
    });
  } finally {
    view.unmount();
    client.clear();
    HTMLElement.prototype.scrollIntoView = original;
  }
});

it.each(["success", "error", "wrong-owner"])(
  "confirms bulk deletion and leaves cover last · %s",
  async (mode) => {
    const client = new QueryClient();
    remove.mockReset().mockResolvedValue({ ownerId: "owner" });
    if (mode !== "success") {
      remove.mockResolvedValueOnce({ ownerId: "owner" });
      if (mode === "error") remove.mockRejectedValueOnce(new Error());
      else remove.mockResolvedValueOnce({ ownerId: "other" });
    }
    read.mockResolvedValue({
      ownerId: "owner",
      canUpload: true,
      photos: ["cover", "second", "third"].map((id) => ({ id, ready: true })),
    });
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = vi.fn();
    const view = render(
      <QueryClientProvider client={client}>
        <ListingPhotos userId="owner" listingId="listing" onBusy={() => {}} />
      </QueryClientProvider>,
    );
    try {
      for (let i = 1; i <= 3; i++)
        fireEvent.click(await view.findByLabelText("選取第 " + i + " 張"));
      const trigger = view.getByRole("button", { name: "刪除所選（3）" });
      fireEvent.click(trigger);
      expect(confirm).toHaveBeenCalledWith(expect.stringContaining("包含目前封面"));
      expect(remove).not.toHaveBeenCalled();
      fireEvent.click(trigger);
      await view.findByText(mode === "success" ? "已刪除 3 張照片" : "已確認刪除 1 / 3 張");
      const ids = mode === "success" ? ["third", "second", "cover"] : ["third", "second"];
      expect(remove.mock.calls).toEqual(
        ids.map((photoId) => [{ data: { photoId, listingId: "listing", expectedOwner: "owner" } }]),
      );
      if (mode !== "success") expect(view.getByRole("alert").textContent).toContain("已停止");
    } finally {
      view.unmount();
      client.clear();
      confirm.mockRestore();
      HTMLElement.prototype.scrollIntoView = original;
      read.mockResolvedValue({ ownerId: "owner", photos: [], canUpload: true });
    }
  },
);

it("moves a photo backward without bypassing the owner-scoped reorder action", async () => {
  const client = new QueryClient();
  reorder.mockReset().mockResolvedValue({ ownerId: "owner" });
  read.mockResolvedValue({
    ownerId: "owner",
    canUpload: true,
    photos: ["cover", "second", "third"].map((id) => ({ id, ready: true })),
  });
  const original = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = vi.fn();
  const view = render(
    <QueryClientProvider client={client}>
      <ListingPhotos userId="owner" listingId="listing" onBusy={() => {}} />
    </QueryClientProvider>,
  );
  try {
    const buttons = await view.findAllByRole("button", { name: "向後移動" });
    expect(buttons[2]).toBeDisabled();
    fireEvent.click(buttons[0]!);
    await waitFor(() =>
      expect(reorder).toHaveBeenCalledWith({
        data: { listingId: "listing", expectedOwner: "owner", ids: ["second", "cover", "third"] },
      }),
    );
  } finally {
    view.unmount();
    client.clear();
    HTMLElement.prototype.scrollIntoView = original;
    read.mockResolvedValue({ ownerId: "owner", photos: [], canUpload: true });
  }
});
