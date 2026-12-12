import fs from "fs";
import path from "path";
import express, { Express } from "express";

/** Merge la fel din src/ și din dist/: urcă până găsește apps/mobile-web. */
function findRepoRoot(start: string): string | null {
  for (let dir = start; ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, "apps", "mobile-web"))) return dir;
    if (dir === path.dirname(dir)) return null;
  }
}

/** Servește paginile web pe același port cu API-ul (un singur tunel la test). */
export function mountWebApps(app: Express) {
  const root = findRepoRoot(__dirname);
  if (!root) return;
  app.use(
    "/vendor/leaflet",
    express.static(path.dirname(require.resolve("leaflet")))
  );
  app.use("/vendor/three", express.static(path.join(root, "node_modules/three")));
  app.use("/command-center", express.static(path.join(root, "apps/command-center")));
  app.use(express.static(path.join(root, "apps/mobile-web")));
}
