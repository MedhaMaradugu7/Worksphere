import { beforeEach, describe, expect, it, vi } from "vitest";

const apiClientMock = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("../../shared/api/apiClient", () => ({ default: apiClientMock }));

import { tasksApi, TASK_STATUSES } from "./api/tasksApi";
import { projectsApi } from "../projects/api/projectsApi";

const resolved = Promise.resolve({ data: { success: true } });

beforeEach(() => {
  vi.clearAllMocks();
  apiClientMock.get.mockReturnValue(resolved);
  apiClientMock.post.mockReturnValue(resolved);
  apiClientMock.patch.mockReturnValue(resolved);
  apiClientMock.delete.mockReturnValue(resolved);
});

describe("Phase 4 tasks API", () => {
  it("includes the backward-compatible status set", () => {
    expect(TASK_STATUSES).toEqual(["todo", "in-progress", "in-review", "blocked", "done"]);
  });

  it("listMine builds query params and hits /tasks/my", async () => {
    await tasksApi.listMine({ status: "todo", search: "report" });
    expect(apiClientMock.get).toHaveBeenCalledWith("/tasks/my?status=todo&search=report");
  });

  it("addComment posts to the task comments endpoint", async () => {
    await tasksApi.addComment("t1", "hello");
    expect(apiClientMock.post).toHaveBeenCalledWith("/tasks/t1/comments", { body: "hello" });
  });

  it("projects list supports Phase 4 filters and omits empties", async () => {
    await projectsApi.list({ search: "Alpha", priority: "high", status: "" });
    expect(apiClientMock.get).toHaveBeenCalledWith("/projects?search=Alpha&priority=high");
  });
});
