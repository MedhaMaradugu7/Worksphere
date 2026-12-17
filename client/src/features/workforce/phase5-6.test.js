import { beforeEach, describe, expect, it, vi } from "vitest";

const apiClientMock = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
}));

vi.mock("../../shared/api/apiClient", () => ({ default: apiClientMock }));

import { leavesApi, coordinationApi } from "./api/coordinationApi";
import { notificationsApi } from "../notifications/api/notificationsApi";
import { analyticsApi } from "../analytics/api/analyticsApi";
import { auditApi } from "../audit/api/auditApi";

const resolved = Promise.resolve({ data: { success: true } });

beforeEach(() => {
  vi.clearAllMocks();
  apiClientMock.get.mockReturnValue(resolved);
  apiClientMock.post.mockReturnValue(resolved);
  apiClientMock.patch.mockReturnValue(resolved);
});

describe("Phase 5 & 6 frontend API clients", () => {
  it("calls leave endpoints properly", async () => {
    await leavesApi.submit({ leaveType: "casual", startDate: "2026-12-20", endDate: "2026-12-21", reason: "Break" });
    expect(apiClientMock.post).toHaveBeenCalledWith("/leaves", expect.objectContaining({ leaveType: "casual" }));

    await leavesApi.review("l1", { decision: "approved", reviewerRemarks: "OK" });
    expect(apiClientMock.patch).toHaveBeenCalledWith("/leaves/l1/review", { decision: "approved", reviewerRemarks: "OK" });
  });

  it("builds coordination query strings cleanly", async () => {
    await coordinationApi.getRecommendations({ projectId: "p1", skill: "React", departmentId: "" });
    expect(apiClientMock.get).toHaveBeenCalledWith("/coordination/recommendations?projectId=p1&skill=React");
  });

  it("calls notifications, analytics, and audit endpoints", async () => {
    await notificationsApi.list({ unread: "true" });
    expect(apiClientMock.get).toHaveBeenCalledWith("/notifications?unread=true");

    await notificationsApi.markAllRead();
    expect(apiClientMock.patch).toHaveBeenCalledWith("/notifications/read-all", {});

    await analyticsApi.get();
    expect(apiClientMock.get).toHaveBeenCalledWith("/analytics");

    await auditApi.list({ entityType: "leave", search: "" });
    expect(apiClientMock.get).toHaveBeenCalledWith("/audit-logs?entityType=leave");
  });
});
