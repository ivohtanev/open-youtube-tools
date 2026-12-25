import { defineConfig } from "wxt";

export default defineConfig({
  srcDir: "src",
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    name: "Open YouTube Tools",
    permissions: ["storage", "downloads"],
    description:
      "Small, modular tools for a more comfortable YouTube experience.",
    ...(browser === "firefox"
      ? {
          browser_specific_settings: {
            gecko: {
              id: "open-youtube-tools@ivohtanev.github.io",
              strict_min_version: "140.0",
              data_collection_permissions: { required: ["none"] },
            },
          },
        }
      : {}),
  }),
});
