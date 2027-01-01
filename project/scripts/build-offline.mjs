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
// Only what the game needs to open is fetched ahead. Pictures are kept once asked for (a match fetches its own when it starts),
// and the bundled questions are left out: a match cannot start without the server.
const files = (await list("dist"))
  .filter((p) => /^dist\/(index\.html|config\.json|(assets|fonts|redesign\/brand)\/.+)$/.test(p) && !/\/assets\/(questions|admin|qr-scan)-/.test(p))
  .map((p) => p.slice(5));
const version = createHash("sha256")
  .update(
    (await Promise.all(files.map((p) => readFile(`dist/${p}`))))
      .map((b) => createHash("sha256").update(b).digest("hex"))
      .join(""),
  )
  .digest("hex")
  .slice(0, 16);
// Covers are asked for with this version (src/cover-url.ts); a new one drops the covers kept before.
const covers = coversVersion("dist");
await writeFile(
  "dist/sw.js",
  `const CACHE='ain-seen-v3-${version}';const COVERS='ain-seen-covers-${covers}';const FILES=${JSON.stringify(["./", ...files.map((p) => "./" + p)])};
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'no-cache'}))))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('ain-seen-')&&k!==CACHE&&k!==COVERS).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;e.respondWith((async()=>{
const keep=(name,r)=>{if(r.ok){const copy=r.clone();e.waitUntil(caches.open(name).then(c=>c.put(e.request,copy)).catch(()=>{}))}return r};
if(e.request.mode==='navigate'){try{return await fetch(e.request)}catch{return await caches.match(e.request)||await caches.match('./index.html')}}
const core=await(await caches.open(CACHE)).match(e.request);if(core)return core;
const cover=u.search.startsWith('?v=')&&(u.pathname.includes('/redesign/categories/')||u.pathname.includes('/redesign/lists/'));
if(cover||u.pathname.includes('/redesign/photos/')){const old=await caches.match(e.request);if(old)return old}
try{const r=await fetch(e.request);return cover?keep(COVERS,r):u.pathname.includes('/redesign/')?keep('bulbul-photos',r):r}catch(x){const old=await caches.match(e.request,{ignoreSearch:true});if(old)return old;throw x}
})())});
`,
);
console.log("Offline cache:", version, files.length, "files");
