import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const html = fileURLToPath(
  new URL("../Estipro CRM Preview.html", import.meta.url),
);
const server = createServer(async (req, res) => {
  if (
    !["GET", "HEAD"].includes(req.method) ||
    !["/", "/crm"].includes(req.url?.split("?")[0])
  ) {
    res.writeHead(404);
    res.end();
    return;
  }
  try {
    const file = await stat(html);
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Length": file.size,
      "Cache-Control": "no-store",
      "X-Estipro-Preview": "local",
      "X-Content-Type-Options": "nosniff",
    });
    if (req.method === "HEAD") res.end();
    else
      createReadStream(html)
        .on("error", () => res.destroy())
        .pipe(res);
  } catch {
    res.writeHead(503);
    res.end("Local preview file is unavailable.");
  }
});
server.on("error", (e) => {
  console.error(e.message);
  process.exitCode = 1;
});
server.listen(Number(process.env.CRM_PREVIEW_PORT ?? 4186), "127.0.0.1");
