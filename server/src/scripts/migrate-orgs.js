/**
 * WorkSphere Phase 2 legacy-data migration.
 *
 * Purpose: group pre-Phase-2 Atlas data (users / projects / tasks with
 * no organization) into organizations WITHOUT deleting anything and
 * WITHOUT silently merging unrelated users.
 *
 * Proposal (dry-run):
 *   - One organization per distinct project owner ("<owner>'s Workspace"),
 *     owner becomes its admin.
 *   - Project members who do NOT own any project become Employee
 *     (member) memberships in that owner's org.
 *   - Project members who DO own other projects are flagged for MANUAL
 *     REVIEW and receive no membership automatically.
 *   - Users with no projects are listed as "onboarding" (they create or
 *     join an organization via the app UI).
 *
 * Usage:
 *   node scripts/migrate-orgs.js            # dry-run (default): prints plan, changes nothing
 *   MIGRATE_CONFIRM=yes node scripts/migrate-orgs.js --apply --dry-run=false
 *
 * --apply requires BOTH --apply and MIGRATE_CONFIRM=yes, is idempotent,
 * and only ADDS documents/fields (organizations, memberships, and the
 * organization ref on projects/tasks). It never deletes records.
 *
 * IMPORTANT: take a MongoDB Atlas backup/snapshot before --apply.
 * This script is intentionally NOT run against production by the agent.
 */

const mongoose = require("mongoose");
const env = require("../config/env");
const Organization = require("../models/Organization");
const OrganizationMembership = require("../models/OrganizationMembership");
const Project = require("../models/Project");
const Task = require("../models/Task");
const User = require("../models/User");

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const confirmed = process.env.MIGRATE_CONFIRM === "yes";

async function buildPlan() {
  const users = await User.find({}).lean();
  const projects = await Project.find({}).lean();
  const tasks = await Task.find({}).lean();

  const userById = new Map(users.map((u) => [String(u._id), u]));

  const projectsByOwner = new Map(); // ownerId -> projects[]
  for (const p of projects) {
    const key = String(p.owner);
    if (!projectsByOwner.has(key)) projectsByOwner.set(key, []);
    projectsByOwner.get(key).push(p);
  }

  const ownerIds = new Set(projectsByOwner.keys());
  const projectsWithOrg = projects.filter((p) => p.organization).length;
  const tasksWithOrg = tasks.filter((t) => t.organization).length;

  const proposals = []; // { ownerId, projectIds, memberUserIds, reviewUserIds }
  const flaggedReview = new Map(); // userId -> reason

  for (const [ownerId, ownerProjects] of projectsByOwner.entries()) {
    const memberUserIds = new Set();
    const reviewUserIds = new Set();

    for (const p of ownerProjects) {
      for (const memberId of p.members || []) {
        const mid = String(memberId);
        if (mid === ownerId) continue;
        if (ownerIds.has(mid)) {
          // Member owns projects elsewhere -> manual review, no auto-merge.
          reviewUserIds.add(mid);
          flaggedReview.set(
            mid,
            `member of ${ownerId}'s project(s) but also owns ${projectsByOwner.get(mid).length} project(s)`
          );
        } else {
          memberUserIds.add(mid);
        }
      }
    }

    proposals.push({
      ownerId,
      owner: userById.get(ownerId) || null,
      projectIds: ownerProjects.map((p) => p._id),
      memberUserIds: [...memberUserIds],
      reviewUserIds: [...reviewUserIds],
    });
  }

  const usersWithNoProjects = users.filter((u) => !ownerIds.has(String(u._id)));

  return {
    totals: {
      users: users.length,
      projects: projects.length,
      tasks: tasks.length,
      projectsAlreadyOrgScoped: projectsWithOrg,
      tasksAlreadyOrgScoped: tasksWithOrg,
    },
    proposals,
    flaggedReview: [...flaggedReview.entries()].map(([userId, reason]) => ({
      userId,
      user: userById.get(userId) || null,
      reason,
    })),
    usersWithNoProjects: usersWithNoProjects.map((u) => ({
      _id: u._id,
      name: u.name,
      email: u.email,
    })),
  };
}

function printPlan(plan) {
  const { totals, proposals, flaggedReview, usersWithNoProjects } = plan;
  console.log("=".repeat(72));
  console.log("WorkSphere Phase 2 migration — DRY RUN PLAN (no changes made)");
  console.log("=".repeat(72));
  console.log(
    `Users: ${totals.users} | Projects: ${totals.projects} (${totals.projectsAlreadyOrgScoped} already org-scoped) | Tasks: ${totals.tasks} (${totals.tasksAlreadyOrgScoped} already org-scoped)`
  );
  console.log("");

  for (const p of proposals) {
    const ownerLabel = p.owner
      ? `${p.owner.name} <${p.owner.email}>`
      : `(user ${p.ownerId} not found)`;
    console.log(`Organization proposal: "${p.owner?.name || "Unknown"}'s Workspace"`);
    console.log(`  admin (creator): ${ownerLabel}`);
    console.log(`  projects (${p.projectIds.length}): ${p.projectIds.map(String).join(", ") || "none"}`);
    console.log(`  employee memberships: ${p.memberUserIds.length ? p.memberUserIds.join(", ") : "none"}`);
    console.log(`  manual review (no auto membership): ${p.reviewUserIds.length ? p.reviewUserIds.join(", ") : "none"}`);
    console.log("");
  }

  if (flaggedReview.length) {
    console.log("MANUAL REVIEW REQUIRED:");
    for (const f of flaggedReview) {
      console.log(`  - ${f.user?.email || f.userId}: ${f.reason}`);
    }
    console.log("");
  }

  console.log(
    `Users with no projects (start at onboarding): ${usersWithNoProjects.length}`
  );
  for (const u of usersWithNoProjects) {
    console.log(`  - ${u.name} <${u.email}>`);
  }
  console.log("");
  console.log(
    "To apply (after reviewing + taking a backup): MIGRATE_CONFIRM=yes node scripts/migrate-orgs.js --apply"
  );
}

async function applyPlan(plan) {
  let orgsCreated = 0;
  let membershipsCreated = 0;
  let projectsUpdated = 0;
  let tasksUpdated = 0;

  for (const proposal of plan.proposals) {
    for (const projectId of proposal.projectIds) {
      const project = await Project.findById(projectId);
      if (!project || project.organization) continue; // idempotent skip

      let organization = await Organization.findOne({ createdBy: proposal.ownerId });
      // Prefer an org whose (migrated) name matches; otherwise create one.
      if (!organization || !String(organization.name).includes("Workspace (migrated)")) {
        const ownerName = proposal.owner?.name || "Workspace";
        const slug = await Organization.generateUniqueSlug(`${ownerName} Workspace migrated`);
        organization = await Organization.create({
          name: `${ownerName}'s Workspace (migrated)`,
          slug,
          createdBy: proposal.ownerId,
        });
        orgsCreated += 1;
      }

      // Owner = admin (idempotent).
      const ownerMembership = await OrganizationMembership.findOne({
        user: proposal.ownerId,
        organization: organization._id,
      });
      if (!ownerMembership) {
        await OrganizationMembership.create({
          user: proposal.ownerId,
          organization: organization._id,
          role: "admin",
          status: "active",
        });
        membershipsCreated += 1;
      }

      // Non-owner project members = Employees (idempotent).
      for (const memberId of proposal.memberUserIds) {
        const existing = await OrganizationMembership.findOne({
          user: memberId,
          organization: organization._id,
        });
        if (!existing) {
          await OrganizationMembership.create({
            user: memberId,
            organization: organization._id,
            role: "member",
            status: "active",
          });
          membershipsCreated += 1;
        }
      }

      project.organization = organization._id;
      await project.save();
      projectsUpdated += 1;

      const taskResult = await Task.updateMany(
        { project: project._id, organization: null },
        { $set: { organization: organization._id } }
      );
      tasksUpdated += taskResult.modifiedCount || 0;

      // Set the owner's active organization to the migrated org.
      const owner = await User.findById(proposal.ownerId);
      if (owner && !owner.activeOrganizationId) {
        owner.activeOrganizationId = organization._id;
        await owner.save({ validateBeforeSave: false });
      }
    }
  }

  console.log(
    `Applied: organizations created=${orgsCreated}, memberships created=${membershipsCreated}, projects updated=${projectsUpdated}, tasks updated=${tasksUpdated}`
  );
}

async function main() {
  await mongoose.connect(env.MONGODB_URI);
  try {
    const plan = await buildPlan();
    printPlan(plan);

    if (APPLY) {
      if (!confirmed) {
        console.error(
          "Refusing to apply: set MIGRATE_CONFIRM=yes (and take a backup first)."
        );
        process.exitCode = 1;
        return;
      }
      await applyPlan(plan);
    } else {
      console.log("Dry-run only. No documents were created or modified.");
    }
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error("Migration failed:", error.message);
    process.exit(1);
  });
}

module.exports = { buildPlan, printPlan, applyPlan };
