import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";

export default defineConfig({
  plugins: [react()],
  base: "./",
  build: {
    outDir: "build",
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        "entry": resolve(__dirname, "jira-issue-panel.html"),
        "entry-2": resolve(__dirname, "jira-project-page.html"),
        "entry-3": resolve(__dirname, "confluence-page-banner.html"),
      },
    },
  },
});
