export async function authenticatedFetch({
  url,
  init,
  fetchImpl,
  getAccessToken,
  refreshAccessToken,
  signOut,
  onUnauthorized,
}) {
  const send = async (token) => {
    const headers = new Headers(init?.headers);
    headers.set("Authorization", `Bearer ${token}`);
    return fetchImpl(url, { ...init, headers });
  };

  const accessToken = await getAccessToken();
  if (!accessToken) throw new Error("Sign in is required to use this service.");

  let response = await send(accessToken);
  if (response.status !== 401) return response;

  const refreshedToken = await refreshAccessToken();
  if (refreshedToken) response = await send(refreshedToken);
  if (response.status !== 401) return response;

  await signOut();
  onUnauthorized?.();
  throw new Error("Your session expired. Sign in again to continue.");
}
