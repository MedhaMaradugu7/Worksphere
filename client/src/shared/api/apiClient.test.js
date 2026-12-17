// @vitest-environment jsdom

import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  refreshSession,
  resetRefreshSessionForTests,
} from "./apiClient";

beforeEach(() => {
  resetRefreshSessionForTests();
  vi.restoreAllMocks();
});

describe("single-flight refreshSession", () => {
  it("shares one in-flight refresh between concurrent callers", async () => {
    let resolvePost;
    const post = vi.fn(
      () =>
        new Promise((resolve) => {
          resolvePost = resolve;
        })
    );
    const client = { post };

    const first = refreshSession(client);
    const second = refreshSession(client);
    const third = refreshSession(client);

    expect(first).toBe(second);
    expect(second).toBe(third);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("/auth/refresh", {}, { _skipRefresh: true });

    resolvePost({ data: { success: true, data: { user: { _id: "user-1" } } } });
    await expect(first).resolves.toEqual({
      success: true,
      data: { user: { _id: "user-1" } },
    });
  });

  it("clears the in-flight promise after success so a later refresh can run", async () => {
    const client = {
      post: vi
        .fn()
        .mockResolvedValueOnce({ data: { success: true, data: { n: 1 } } })
        .mockResolvedValueOnce({ data: { success: true, data: { n: 2 } } }),
    };

    await expect(refreshSession(client)).resolves.toEqual({
      success: true,
      data: { n: 1 },
    });
    await expect(refreshSession(client)).resolves.toEqual({
      success: true,
      data: { n: 2 },
    });
    expect(client.post).toHaveBeenCalledTimes(2);
  });

  it("releases failed waiters and clears the promise so the next attempt is not stuck", async () => {
    const client = {
      post: vi
        .fn()
        .mockRejectedValueOnce({ status: 401, message: "Invalid refresh token" })
        .mockResolvedValueOnce({ data: { success: true, data: { n: 2 } } }),
    };

    const first = refreshSession(client);
    const second = refreshSession(client);
    expect(first).toBe(second);

    await expect(first).rejects.toEqual({
      status: 401,
      message: "Invalid refresh token",
    });
    await expect(second).rejects.toEqual({
      status: 401,
      message: "Invalid refresh token",
    });

    await expect(refreshSession(client)).resolves.toEqual({
      success: true,
      data: { n: 2 },
    });
    expect(client.post).toHaveBeenCalledTimes(2);
  });
});
