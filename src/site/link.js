// Puts a whole program into the address of a page. Nothing is sent to a server.
const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const un64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
export const pack = async (src) => b64(await through(new TextEncoder().encode(src), new CompressionStream("deflate-raw")));
export const unpack = async (s) => new TextDecoder().decode(await through(un64(s), new DecompressionStream("deflate-raw")));
export const linkTo = async (src, wall) => `/play/#${wall && wall !== "white" ? wall + "~" : "~"}${await pack(src)}`;
