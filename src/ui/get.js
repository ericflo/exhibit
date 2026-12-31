// Gets a file, as text or as something else, or null if there is no such file. When the server fails for a moment or the
// connection breaks, it tries again and waits a little longer each time.
export async function get(url, as = "text", tries = 5, wait = 500) {
  try {
    const reply = await fetch(url);
    if (reply.status < 500) return reply.ok ? await reply[as]() : null;
  } catch {
    // The next try is below.
  }
  if (tries <= 1) throw new Error(`${url} didn’t arrive.`);
  await new Promise((r) => setTimeout(r, wait));
  return get(url, as, tries - 1, Math.min(2 * wait, 8000));
}
