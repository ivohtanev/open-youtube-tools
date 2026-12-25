import { defineBackground } from "wxt/utils/define-background";
import { browser } from "wxt/browser";

type DownloadState = "complete" | "interrupted" | undefined;

// Firefox rejects data: URLs in downloads.download. Decode the PNG in the
// background page and download an extension-owned blob URL instead.
async function downloadScreenshot(url: string, filename: string) {
  if (!import.meta.env.FIREFOX)
    return browser.downloads.download({ url, filename, saveAs: true });

  const blob = await (await fetch(url)).blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    const id = await browser.downloads.download({
      url: objectUrl,
      filename,
      saveAs: true,
    });
    if ((await waitForDownload(id)) !== "complete")
      throw new Error("Screenshot download did not complete.");
    return id;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function finalDownloadState(state: string | undefined): DownloadState {
  return state === "complete" || state === "interrupted" ? state : undefined;
}

async function waitForDownload(id: number): Promise<DownloadState> {
  const [current] = await browser.downloads.search({ id });
  if (!current) return undefined;
  const currentState = finalDownloadState(current.state);
  if (currentState) return currentState;
  return new Promise<DownloadState>((resolve) => {
    const listener = (delta: { id: number; state?: { current?: string } }) => {
      const state =
        delta.id === id ? finalDownloadState(delta.state?.current) : undefined;
      if (!state) return;
      browser.downloads.onChanged.removeListener(listener);
      resolve(state);
    };
    browser.downloads.onChanged.addListener(listener);
    // Re-check in case the download finished between search() and addListener().
    void browser.downloads.search({ id }).then(([item]) => {
      const state = finalDownloadState(item?.state);
      if (!state) return;
      browser.downloads.onChanged.removeListener(listener);
      resolve(state);
    });
  });
}

export default defineBackground(() => {
  browser.runtime.onMessage.addListener(async (message, sender) => {
    if (message?.type !== "save-video-screenshot") return;
    if (
      !sender.url?.startsWith("https://www.youtube.com/") ||
      typeof message.url !== "string" ||
      !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(message.url) ||
      typeof message.filename !== "string" ||
      !/^youtube-[a-zA-Z0-9_-]+-\d+ms\.png$/.test(message.filename)
    )
      return { error: "Invalid screenshot request." };
    try {
      await downloadScreenshot(message.url, message.filename);
      return { ok: true };
    } catch (error) {
      // Closing the native Save As dialog is a normal cancellation.
      if (error instanceof Error && /cancel/i.test(error.message))
        return { ok: true };
      return {
        error: "Could not open the screenshot save dialog. Please try again.",
      };
    }
  });
});
