import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const frontendRoot = fileURLToPath(new URL(".", import.meta.url));
const projectRoot = fileURLToPath(new URL("..", import.meta.url));
const htmlEntries = readdirSync(frontendRoot)
    .filter((file) => file.endsWith(".html"))
    .map((file) => fileURLToPath(new URL(file, import.meta.url)));

export default defineConfig({
    root: frontendRoot,
    envDir: projectRoot,
    build: {
        rollupOptions: {
            input: htmlEntries
        }
    }
});
