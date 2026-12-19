import assert from "node:assert/strict";
import { describe, it, beforeEach, afterEach } from "node:test";
import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios";
import api from "./api";
import { clearClientAuthState, syncSessionAccessToken } from "./auth-client";
import { clearTeamNavScopeCache, fetchTeamNavScope } from "./team-center";
import type { TeamScopeSummary } from "@/types/team-center";

function makeScope(userId: string, orgName: string): TeamScopeSummary {
  return {
    hasAccess: true,
    canAccessConsole: false,
    hasDashboardAccess: true,
    hasAttendanceAccess: false,
    hasCertificatesAccess: false,
    proctoredSessionCount: 0,
    managedRootUnits: [
      {
        id: `unit-${userId}`,
        code: userId.toUpperCase(),
        nameI18n: { en: orgName },
        type: "DEPARTMENT",
        parentId: null,
      },
    ],
    managedUnitIds: [`unit-${userId}`],
    totalUnits: 1,
    totalEmployees: 10,
  };
}

describe("Team Nav Scope Cache & Auth Invalidation", () => {
  const originalAdapter = api.defaults.adapter;
  const originalNow = Date.now;

  beforeEach(() => {
    clearTeamNavScopeCache();
    syncSessionAccessToken(null);
    Date.now = originalNow;
  });

  afterEach(() => {
    api.defaults.adapter = originalAdapter;
    Date.now = originalNow;
    clearTeamNavScopeCache();
    syncSessionAccessToken(null);
  });

  it("loads scope for Account A, deduplicates concurrent callers, and respects 30s TTL", async () => {
    let calls = 0;
    let now = 1_000_000;
    Date.now = () => now;

    api.defaults.adapter = (async (config: InternalAxiosRequestConfig) => {
      calls += 1;
      assert.equal(config.url, "/team-center/scope");
      assert.equal(config.headers.Authorization, "Bearer tok-a");
      return {
        data: makeScope("user-a", "Org A"),
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    }) as AxiosAdapter;

    const p1 = fetchTeamNavScope("user-a", "tok-a");
    const p2 = fetchTeamNavScope("user-a", "tok-a");
    assert.equal(p1, p2);
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.equal(calls, 1);
    assert.equal(r1.managedRootUnits[0]?.nameI18n?.en, "Org A");
    assert.equal(r2.managedRootUnits[0]?.nameI18n?.en, "Org A");

    now += 29_999;
    const r3 = await fetchTeamNavScope("user-a", "tok-a");
    assert.equal(calls, 1);
    assert.equal(r3.managedRootUnits[0]?.nameI18n?.en, "Org A");

    now += 2;
    const r4 = await fetchTeamNavScope("user-a", "tok-a");
    assert.equal(calls, 2);
    assert.equal(r4.managedRootUnits[0]?.nameI18n?.en, "Org A");
  });

  it("bypasses cache when AbortSignal is provided", async () => {
    let calls = 0;
    api.defaults.adapter = (async (config: InternalAxiosRequestConfig) => {
      calls += 1;
      return {
        data: makeScope("user-a", "Org A"),
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    }) as AxiosAdapter;

    const controller = new AbortController();
    await fetchTeamNavScope("user-a", "tok-a", controller.signal);
    await fetchTeamNavScope("user-a", "tok-a", controller.signal);
    assert.equal(calls, 2);
  });

  it("clears cache entry on rejection so subsequent calls retry", async () => {
    let calls = 0;
    api.defaults.adapter = (async (config: InternalAxiosRequestConfig) => {
      calls += 1;
      if (calls === 1) {
        throw new Error("Network failure");
      }
      return {
        data: makeScope("user-a", "Org A"),
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    }) as AxiosAdapter;

    await assert.rejects(() => fetchTeamNavScope("user-a", "tok-a"), /Network failure/);
    const recovered = await fetchTeamNavScope("user-a", "tok-a");
    assert.equal(calls, 2);
    assert.equal(recovered.managedRootUnits[0]?.nameI18n?.en, "Org A");
  });

  it("invalidates Account A cache on clearClientAuthState and isolates Account B", async () => {
    let calls = 0;
    api.defaults.adapter = (async (config: InternalAxiosRequestConfig) => {
      calls += 1;
      const auth = String(config.headers.Authorization ?? "");
      const isB = auth === "Bearer tok-b";
      return {
        data: makeScope(isB ? "user-b" : "user-a", isB ? "Org B" : "Org A"),
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    }) as AxiosAdapter;

    const scopeA = await fetchTeamNavScope("user-a", "tok-a");
    assert.equal(scopeA.managedRootUnits[0]?.nameI18n?.en, "Org A");

    clearClientAuthState(false);

    const scopeB = await fetchTeamNavScope("user-b", "tok-b");
    assert.equal(calls, 2);
    assert.equal(scopeB.managedRootUnits[0]?.nameI18n?.en, "Org B");
    assert.notEqual(scopeB.managedRootUnits[0]?.id, scopeA.managedRootUnits[0]?.id);
  });

  it("does not let a pending Account A request clobber Account B cache when settling late", async () => {
    let resolveA!: (value: TeamScopeSummary) => void;
    let rejectA!: (reason?: unknown) => void;
    let mode: "resolve" | "reject" = "resolve";

    api.defaults.adapter = ((config: InternalAxiosRequestConfig) => {
      const auth = String(config.headers.Authorization ?? "");
      if (auth === "Bearer tok-a") {
        return new Promise((resolve, reject) => {
          resolveA = (data) =>
            resolve({ data, status: 200, statusText: "OK", headers: {}, config });
          rejectA = reject;
        });
      }
      return Promise.resolve({
        data: makeScope("user-b", "Org B"),
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      });
    }) as AxiosAdapter;

    const pendingA = fetchTeamNavScope("user-a", "tok-a");
    clearClientAuthState(false);
    const scopeB = await fetchTeamNavScope("user-b", "tok-b");
    assert.equal(scopeB.managedRootUnits[0]?.nameI18n?.en, "Org B");

    if (mode === "resolve") {
      resolveA(makeScope("user-a", "Org A"));
      await pendingA;
    }

    const cachedB = await fetchTeamNavScope("user-b", "tok-b");
    assert.equal(cachedB.managedRootUnits[0]?.nameI18n?.en, "Org B");

    clearTeamNavScopeCache();
    mode = "reject";
    const pendingA2 = fetchTeamNavScope("user-a", "tok-a");
    const scopeB2 = await fetchTeamNavScope("user-b", "tok-b");
    assert.equal(scopeB2.managedRootUnits[0]?.nameI18n?.en, "Org B");
    rejectA(new Error("late failure"));
    await assert.rejects(() => pendingA2, /late failure/);

    const cachedB2 = await fetchTeamNavScope("user-b", "tok-b");
    assert.equal(cachedB2.managedRootUnits[0]?.nameI18n?.en, "Org B");
  });
});
