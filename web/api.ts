export async function api(path: string, body?: object) {
  const token = localStorage.getItem("token");
  const res = await fetch("/api" + path, {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  }).catch(() => { throw new Error("No connection. Check your internet and try again."); });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token && !path.startsWith("/auth")) {
    localStorage.removeItem("token"); localStorage.removeItem("name"); location.reload();
  }
  if (!res.ok) throw new Error(data.error ?? "Something went wrong. Try again.");
  return data;
}
