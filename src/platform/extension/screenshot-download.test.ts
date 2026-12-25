import { afterEach, beforeEach, expect, it, vi } from "vitest";

const {
  addListener,
  download,
  search,
  onChangedAdd,
  onChangedRemove,
  fetchMock,
  createObjectURL,
  revokeObjectURL,
} = vi.hoisted(() => ({
  addListener: vi.fn(),
  download: vi.fn(),
  search: vi.fn(),
  onChangedAdd: vi.fn(),
  onChangedRemove: vi.fn(),
  fetchMock: vi.fn(),
  createObjectURL: vi.fn(() => "blob:extension-screenshot"),
  revokeObjectURL: vi.fn(),
}));
vi.mock("wxt/browser", () => ({
  browser: {
    runtime: { onMessage: { addListener } },
    downloads: {
      download,
      search,
      onChanged: { addListener: onChangedAdd, removeListener: onChangedRemove },
    },
  },
}));
import background from "../../entrypoints/background";

const image = {
  type: "save-video-screenshot",
  url: "data:image/png;base64,YWJj",
  filename: "youtube-abc-1000ms.png",
};
let receive: (message: unknown, sender: { url: string }) => Promise<unknown>;
const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;
beforeEach(() => {
  download.mockReset();
  search.mockReset();
  onChangedAdd.mockReset();
  onChangedRemove.mockReset();
  fetchMock.mockReset();
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  background.main();
  receive = addListener.mock.lastCall![0];
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  if (originalCreateObjectURL === undefined)
    Reflect.deleteProperty(URL, "createObjectURL");
  else URL.createObjectURL = originalCreateObjectURL;
  if (originalRevokeObjectURL === undefined)
    Reflect.deleteProperty(URL, "revokeObjectURL");
  else URL.revokeObjectURL = originalRevokeObjectURL;
});
it("opens Save As with the captured PNG and suggested filename", async () => {
  expect(
    await receive(image, { url: "https://www.youtube.com/watch?v=abc" }),
  ).toEqual({ ok: true });
  expect(download).toHaveBeenCalledWith({
    url: image.url,
    filename: image.filename,
    saveAs: true,
  });
});
it("rejects unexpected origins, remote URLs and unsafe filenames", async () => {
  for (const [message, url] of [
    [image, "https://example.com/"],
    [
      { ...image, url: "https://example.com/image.png" },
      "https://www.youtube.com/watch",
    ],
    [{ ...image, filename: "../image.png" }, "https://www.youtube.com/watch"],
  ] as const) {
    expect(await receive(message, { url })).toHaveProperty("error");
  }
  expect(download).not.toHaveBeenCalled();
});
it("handles cancellation and reports other download failures", async () => {
  download.mockRejectedValueOnce(new Error("User canceled"));
  expect(
    await receive(image, { url: "https://www.youtube.com/watch" }),
  ).toEqual({ ok: true });
  download.mockRejectedValueOnce(new Error("Download failed"));
  expect(
    await receive(image, { url: "https://www.youtube.com/watch" }),
  ).toHaveProperty("error");
});

function enableFirefoxDownload() {
  vi.stubEnv("FIREFOX", "true");
  vi.stubGlobal("fetch", fetchMock);
  Object.assign(URL, { createObjectURL, revokeObjectURL });
}
it("uses an extension blob URL in Firefox because data URLs are rejected", async () => {
  enableFirefoxDownload();
  const blob = new Blob(["png"]);
  fetchMock.mockResolvedValueOnce({ blob: async () => blob });
  download.mockResolvedValueOnce(42);
  search.mockResolvedValueOnce([{ id: 42, state: "complete" }]);
  expect(
    await receive(image, { url: "https://www.youtube.com/watch?v=abc" }),
  ).toEqual({ ok: true });
  expect(fetchMock).toHaveBeenCalledWith(image.url);
  expect(createObjectURL).toHaveBeenCalledWith(blob);
  expect(download).toHaveBeenCalledWith({
    url: "blob:extension-screenshot",
    filename: image.filename,
    saveAs: true,
  });
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:extension-screenshot");
});
it("keeps the Firefox blob URL alive until the download finishes", async () => {
  enableFirefoxDownload();
  const blob = new Blob(["png"]);
  fetchMock.mockResolvedValueOnce({ blob: async () => blob });
  download.mockResolvedValueOnce(7);
  search
    .mockResolvedValueOnce([{ id: 7, state: "in_progress" }])
    .mockResolvedValueOnce([{ id: 7, state: "in_progress" }]);
  let changed: ((delta: unknown) => void) | undefined;
  onChangedAdd.mockImplementationOnce((listener: typeof changed) => {
    changed = listener;
  });
  const pending = receive(image, { url: "https://www.youtube.com/watch" });
  await vi.waitFor(() => expect(changed).toBeTypeOf("function"));
  expect(revokeObjectURL).not.toHaveBeenCalled();
  changed!({ id: 7, state: { current: "complete" } });
  expect(await pending).toEqual({ ok: true });
  expect(onChangedRemove).toHaveBeenCalledWith(changed);
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:extension-screenshot");
});
it("reports an interrupted Firefox download and revokes the blob URL", async () => {
  enableFirefoxDownload();
  fetchMock.mockResolvedValueOnce({ blob: async () => new Blob(["png"]) });
  download.mockResolvedValueOnce(9);
  search.mockResolvedValueOnce([{ id: 9, state: "interrupted" }]);
  expect(
    await receive(image, { url: "https://www.youtube.com/watch" }),
  ).toHaveProperty("error");
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:extension-screenshot");
});
it("revokes the Firefox blob URL when saving is cancelled", async () => {
  enableFirefoxDownload();
  fetchMock.mockResolvedValueOnce({ blob: async () => new Blob(["png"]) });
  download.mockRejectedValueOnce(new Error("Download canceled by the user"));
  expect(
    await receive(image, { url: "https://www.youtube.com/watch" }),
  ).toEqual({ ok: true });
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:extension-screenshot");
});
