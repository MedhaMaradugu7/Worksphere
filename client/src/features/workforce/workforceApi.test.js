import { beforeEach, describe, expect, it, vi } from "vitest";

const apiClientMock = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("../../shared/api/apiClient", () => ({ default: apiClientMock }));

import { workforceApi } from "./api/workforceApi";

const resolved = Promise.resolve({ data: { success: true } });

beforeEach(() => {
  vi.clearAllMocks();
  apiClientMock.get.mockReturnValue(resolved);
  apiClientMock.post.mockReturnValue(resolved);
  apiClientMock.patch.mockReturnValue(resolved);
  apiClientMock.delete.mockReturnValue(resolved);
});

describe("workforceApi", () => {
  it("builds employee directory query parameters", async () => {
    await workforceApi.listEmployees({ search: "Evan", departmentId: "dept-1", page: 2, limit: 20, skill: "" });
    expect(apiClientMock.get).toHaveBeenCalledWith("/employees?search=Evan&departmentId=dept-1&page=2&limit=20");
  });

  it("uses narrow endpoints for status, transfer, and reporting assignment", async () => {
    await workforceApi.updateEmploymentStatus("emp-1", "on-leave");
    expect(apiClientMock.patch).toHaveBeenCalledWith("/employees/emp-1/employment-status", { employmentStatus: "on-leave" });

    await workforceApi.transferEmployee("emp-1", "dept-2");
    expect(apiClientMock.patch).toHaveBeenCalledWith("/employees/emp-1/transfer", { departmentId: "dept-2" });

    await workforceApi.assignReportingManager("emp-1", "emp-2");
    expect(apiClientMock.patch).toHaveBeenCalledWith("/employees/emp-1/reporting-manager", { reportingManagerId: "emp-2" });
  });

  it("uses dedicated profile, department-head, and reporting endpoints", async () => {
    await workforceApi.getMyProfile();
    expect(apiClientMock.get).toHaveBeenCalledWith("/employees/me-profile");

    await workforceApi.assignDepartmentHead("dept-1", "emp-2");
    expect(apiClientMock.patch).toHaveBeenCalledWith("/departments/dept-1/head", { departmentHeadId: "emp-2" });

    await workforceApi.getMyManager();
    expect(apiClientMock.get).toHaveBeenCalledWith("/reporting/my-manager");

    await workforceApi.getStats();
    expect(apiClientMock.get).toHaveBeenCalledWith("/reporting/stats");
  });
});
