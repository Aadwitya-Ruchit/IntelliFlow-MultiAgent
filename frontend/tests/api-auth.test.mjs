import { test } from "node:test";
import assert from "node:assert/strict";
import { authenticatedFetch } from "../src/lib/authenticatedFetch.mjs";

test("authenticated requests attach the session bearer token", async () => {
  let authorization;
  const response = await authenticatedFetch({
    url: "https://api.example.test/api/v1/workflows",
    init: { method: "GET", headers: { "Content-Type": "application/json" } },
    fetchImpl: async (_url, options) => {
      authorization = options.headers.get("Authorization");
      return new Response("[]", { status: 200 });
    },
    getAccessToken: async () => "test-access-token",
    refreshAccessToken: async () => null,
    signOut: async () => {},
  });

  assert.equal(response.status, 200);
  assert.equal(authorization, "Bearer test-access-token");
});

test("expired sessions refresh once and sign out if the refreshed token is rejected", async () => {
  const sentTokens = [];
  let signOutCount = 0;
  let unauthorizedCount = 0;
  await assert.rejects(
    authenticatedFetch({
      url: "https://api.example.test/api/v1/workflows",
      fetchImpl: async (_url, options) => {
        sentTokens.push(options.headers.get("Authorization"));
        return new Response("{}", { status: 401 });
      },
      getAccessToken: async () => "expired-token",
      refreshAccessToken: async () => "refreshed-token",
      signOut: async () => { signOutCount += 1; },
      onUnauthorized: () => { unauthorizedCount += 1; },
    }),
    /session expired/i,
  );

  assert.deepEqual(sentTokens, ["Bearer expired-token", "Bearer refreshed-token"]);
  assert.equal(signOutCount, 1);
  assert.equal(unauthorizedCount, 1);
});

test("requests fail closed when there is no signed-in session", async () => {
  let fetchCount = 0;
  await assert.rejects(
    authenticatedFetch({
      url: "https://api.example.test/api/v1/workflows",
      fetchImpl: async () => { fetchCount += 1; return new Response("{}", { status: 200 }); },
      getAccessToken: async () => null,
      refreshAccessToken: async () => null,
      signOut: async () => {},
    }),
    /sign in is required/i,
  );
  assert.equal(fetchCount, 0);
});


test("authenticatedFetch propagates caller AbortSignal cancellation without swallowing aborts", async () => {
  const controller = new AbortController();
  let abortedObserved = false;

  const pending = authenticatedFetch({
    url: "https://api.example.test/api/v1/chat",
    init: { method: "POST", signal: controller.signal },
    fetchImpl: (_url, options) =>
      new Promise((_resolve, reject) => {
        options.signal.addEventListener("abort", () => {
          abortedObserved = true;
          reject(new DOMException("The operation was aborted.", "AbortError"));
        });
      }),
    getAccessToken: async () => "valid-token",
    refreshAccessToken: async () => null,
    signOut: async () => {},
  });

  setTimeout(() => controller.abort(), 15);
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(abortedObserved, true);
});
