// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import MyProfilePage from "../../pages/MyProfilePage";
import EmployeeDirectoryPage from "../../pages/EmployeeDirectoryPage";
import EmployeeDetailsPage from "../../pages/EmployeeDetailsPage";
import { workforceApi } from "./api/workforceApi";
import {
  canAdministerWorkforce,
  canAssignReporting,
  canManageDepartments,
  canViewWorkforce,
} from "./permissions";

vi.mock("./api/workforceApi", async () => {
  const actual = await vi.importActual("./api/workforceApi");
  return {
    ...actual,
    workforceApi: {
      ...actual.workforceApi,
      getMyProfile: vi.fn(),
      getMyManager: vi.fn(),
      listEmployees: vi.fn(),
      getEmployee: vi.fn(),
      listDepartments: vi.fn(),
      getDirectReports: vi.fn(),
    },
  };
});

vi.mock("../auth/store/AuthContext", () => ({
  useAuth: () => ({
    user: { _id: "user-1", name: "Test User" },
    activeOrganization: { _id: "org-1", name: "Acme" },
    orgRole: "member",
  }),
}));

afterEach(() => {
  cleanup();
});

const wrap = (ui) =>
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        {ui}
      </QueryClientProvider>
    </MemoryRouter>
  );

describe("workforce presentation permissions", () => {
  it("only Admin sees workforce administration actions", () => {
    expect(canAdministerWorkforce("admin")).toBe(true);
    expect(canAdministerWorkforce("manager")).toBe(false);
    expect(canAdministerWorkforce("member")).toBe(false);
    expect(canManageDepartments("manager")).toBe(false);
    expect(canAssignReporting("manager")).toBe(false);
  });

  it("all organization roles can view the workforce directory", () => {
    expect(canViewWorkforce("admin")).toBe(true);
    expect(canViewWorkforce("manager")).toBe(true);
    expect(canViewWorkforce("member")).toBe(true);
    expect(canViewWorkforce(null)).toBe(false);
  });
});

describe("MyProfilePage without an employee profile", () => {
  it("shows a deliberate empty state instead of a form or error", async () => {
    workforceApi.getMyProfile.mockRejectedValueOnce(Object.assign(new Error("Employee profile not found"), { status: 404 }));
    workforceApi.getMyManager.mockResolvedValueOnce({ data: null });

    wrap(<MyProfilePage />);

    expect(await screen.findByText(/do not yet have an employee profile/i)).toBeTruthy();
    expect(screen.queryByLabelText(/phone number/i)).toBeNull();
  });
});

describe("Employee directory & details availability visibility", () => {
  it("renders separate Employment Status, Availability badges, and privacy-scoped upcoming leaves", async () => {
    workforceApi.listDepartments.mockResolvedValueOnce({ data: [] });
    workforceApi.listEmployees.mockResolvedValueOnce({
      data: [
        {
          _id: "emp-1",
          employeeId: "EMP001",
          fullName: "Aarav Mehta",
          designation: "Backend Engineer",
          employmentStatus: "active",
          availabilityStatus: "On Leave",
          canViewLeaveDetails: true,
          currentLeave: {
            _id: "l1",
            leaveType: "sick",
            startDate: "2026-12-16T00:00:00.000Z",
            endDate: "2026-12-18T23:59:59.000Z",
          },
          upcomingLeave: [
            {
              _id: "l2",
              leaveType: "earned",
              startDate: "2026-12-28T00:00:00.000Z",
              endDate: "2026-12-30T23:59:59.000Z",
            },
          ],
        },
        {
          _id: "emp-2",
          employeeId: "EMP002",
          fullName: "Neha Rao",
          designation: "Product Designer",
          employmentStatus: "active",
          availabilityStatus: "Available",
        },
        {
          _id: "emp-3",
          employeeId: "EMP003",
          fullName: "Rohan Das",
          designation: "QA Analyst",
          employmentStatus: "inactive",
          availabilityStatus: "Unavailable",
        },
      ],
      pagination: { page: 1, pages: 1, total: 3 },
    });

    wrap(<EmployeeDirectoryPage />);

    expect(await screen.findByText("Aarav Mehta")).toBeTruthy();
    const table = within(screen.getByRole("table"));
    expect(table.getByText("On Leave")).toBeTruthy();
    expect(table.getByText("Available")).toBeTruthy();
    expect(table.getByText("Unavailable")).toBeTruthy();
    expect(table.getAllByText("Active").length).toBe(2);
    expect(table.getAllByLabelText("Leave schedule restricted").length).toBe(2);
  });

  it("EmployeeDetailsPage shows active/upcoming leave details when authorized", async () => {
    workforceApi.getEmployee.mockResolvedValueOnce({
      data: {
        _id: "emp-1",
        employeeId: "EMP001",
        fullName: "Aarav Mehta",
        designation: "Backend Engineer",
        employmentType: "full-time",
        employmentStatus: "active",
        availabilityStatus: "Available",
        canViewLeaveDetails: true,
        currentLeave: null,
        upcomingLeave: [
          {
            _id: "l2",
            leaveType: "earned",
            startDate: "2026-12-28T00:00:00.000Z",
            endDate: "2026-12-30T23:59:59.000Z",
            totalDays: 3,
          },
        ],
        skills: ["Node.js"],
      },
    });
    workforceApi.getDirectReports.mockResolvedValueOnce({ data: [] });

    render(
      <MemoryRouter initialEntries={["/employees/emp-1"]}>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <Routes>
            <Route path="/employees/:id" element={<EmployeeDetailsPage />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Current Availability & Leave Schedule/i)).toBeTruthy();
    expect(screen.getByText("Aarav Mehta")).toBeTruthy();
    expect(screen.getByText(/3 business days/i)).toBeTruthy();
  });
});
