/** Serves the built site for the scripts that look at it, under the same folder as at its final address. */
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, resolve, sep } from "node:path";

const SITE = resolve(import.meta.dirname, "../web/dist");
const FOLDER = "/siliconloom/";
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

export async function serveSite(): Promise<{ address: string; close: () => void }> {
  if (!existsSync(resolve(SITE, "index.html"))) throw new Error("Run pnpm build first.");
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    const inside = pathname.startsWith(FOLDER) ? pathname.slice(FOLDER.length) : undefined;
    let file = inside === undefined ? undefined : resolve(SITE, decodeURIComponent(inside));
    if (file !== undefined && extname(file) === "") file = resolve(file, "index.html");
    // Nothing outside the site, whatever the address says.
    if (file === undefined || !file.startsWith(SITE + sep) || !existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    response.end(readFileSync(file));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  return {
    address: `http://127.0.0.1:${port}${FOLDER}`,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
