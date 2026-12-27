// Shared helper for the Phase 0A probe scripts. Never prints the token.
const token = (process.env.IG_PROBE_TOKEN ?? "").trim();
if (!token) {
  console.error("IG_PROBE_TOKEN is empty. Paste the token into .env.local and save the file.");
  process.exit(1);
}
const version = process.env.IG_API_VERSION ?? "v27.0";
const base = `https://graph.facebook.com/${version}`;

const redact = (text) => text.replaceAll(token, "[token hidden]");

export async function call(label, path, { method = "GET", params = {} } = {}) {
  const url = new URL(`${base}/${path}`);
  const init = { method, headers: { Authorization: `Bearer ${token}` } };
  if (method === "GET") {
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  } else {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(params);
  }
  console.log(`\n=== ${label}: ${method} /${path}`);
  try {
    const res = await fetch(url, init);
    const text = await res.text();
    console.log(`status ${res.status}`);
    for (const [name, value] of res.headers) {
      if (name.includes("usage")) console.log(`${name}: ${value}`);
    }
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = { raw: text.slice(0, 500) };
    }
    console.log(redact(JSON.stringify(body, null, 2)));
    if (!res.ok) process.exitCode = 1;
    return { ok: res.ok, body };
  } catch (error) {
    console.log(redact(`request failed: ${error.message} ${error.cause?.code ?? ""}`));
    process.exitCode = 1;
    return { ok: false, body: null };
  }
}
