/** Set by vite.config.ts from the cover files themselves; the server and the tests have none. */
declare const __COVERS__: string | undefined;
const version = typeof __COVERS__ === "string" ? __COVERS__ : "";
/** A cover keeps its file name when its picture changes, so its address carries a version: without it a device goes on showing the copy it saved. */
export const versioned = (url: string, v: string): string =>
  v && /^\.\/redesign\/(categories|lists)\/[^?]+$/.test(url) ? `${url}?v=${v}` : url;
export const coverUrl = (url: string): string => versioned(url, version);
