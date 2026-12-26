import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { coversVersion } from "./covers-version.mjs";
async function list(dir) {
  const rows = await readdir(dir, { withFileTypes: true });
  return (
    await Promise.all(
      rows.map((r) =>
        r.isDirectory() ? list(`${dir}/${r.name}`) : `${dir}/${r.name}`,
      ),
    )
  ).flat();
}
// The question photos are too many to fetch ahead: each one is kept on the device once a match shows it.
const files = (await list("dist"))
  .filter((p) => !p.endsWith("/sw.js") && !p.startsWith("dist/redesign/photos/"))
  .map((p) => p.slice(5));
const version = createHash("sha256")
  .update(
    (await Promise.all(files.map((p) => readFile(`dist/${p}`))))
      .map((b) => createHash("sha256").update(b).digest("hex"))
      .join(""),
  )
  .digest("hex")
  .slice(0, 16);
// Covers are kept under the address the game asks for (src/cover-url.ts).
const covers = coversVersion("dist");
const address = (p) => "./" + p + (/^redesign\/(categories|lists)\//.test(p) ? `?v=${covers}` : "");
await writeFile(
  "dist/sw.js",
  `const CACHE='ain-seen-v3-${version}';const FILES=${JSON.stringify(["./", ...files.map(address)])};
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'no-cache'}))))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('ain-seen-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;e.respondWith((async()=>{const cached=await caches.match(e.request);if(e.request.mode==='navigate'){try{return await fetch(e.request)}catch{return cached||await caches.match('./index.html')}}if(cached)return cached;let r;try{r=await fetch(e.request)}catch(x){const old=await caches.match(e.request,{ignoreSearch:true});if(old)return old;throw x}if(r.ok&&new URL(e.request.url).pathname.includes('/redesign/photos/')){const copy=r.clone();e.waitUntil(caches.open('bulbul-photos').then(c=>c.put(e.request,copy)).catch(()=>{}))}return r})())});
`,
);
console.log("Offline cache:", version, files.length, "files");
