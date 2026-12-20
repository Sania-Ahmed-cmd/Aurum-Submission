import { PrismaClient, Role, AssignmentRole } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Demo seed accounts are disabled in production.");
  const demoPassword = process.env.DEMO_PASSWORD;
  if (!demoPassword || demoPassword.length < 12) throw new Error("Set a fresh DEMO_PASSWORD of at least 12 characters.");
  const accounts = [
    { name: "Avery Patel", email: "avery.patel@example.com", role: Role.SALES_REPRESENTATIVE, approvalLimitPercent: 1 },
    { name: "Riya Mehta", email: "riya.mehta@example.com", role: Role.SALES_REPRESENTATIVE, approvalLimitPercent: 1 },
    { name: "Kabir Shah", email: "kabir.shah@example.com", role: Role.SALES_REPRESENTATIVE, approvalLimitPercent: 1 },
    { name: "Mira Desai", email: "mira.desai@example.com", role: Role.SALES_MANAGER, approvalLimitPercent: 3 },
    { name: "Arjun Rao", email: "arjun.rao@example.com", role: Role.ADMINISTRATOR, approvalLimitPercent: null },
  ];
  const users = await Promise.all(accounts.map(async (account) => prisma.user.upsert({
    where: { email: account.email },
    update: { name: account.name, role: account.role, passwordHash: await bcrypt.hash(demoPassword, 12), active: true, approvalLimitPercent: account.approvalLimitPercent },
    create: { name: account.name, email: account.email, role: account.role, passwordHash: await bcrypt.hash(demoPassword, 12), active: true, approvalLimitPercent: account.approvalLimitPercent },
  })));

  const projectSpecs = [
    { code: "aurum-gardens", name: "Aurum Gardens", location: "Powai, Mumbai" },
  ];
  const projects = await Promise.all(projectSpecs.map((project) => prisma.project.upsert({ where: { code: project.code }, update: project, create: project })));
  const repUsers = users.filter((user) => user.role === Role.SALES_REPRESENTATIVE);
  for (const [index, user] of repUsers.entries()) {
    const project = projects[index % projects.length];
    await prisma.projectAssignment.upsert({
      where: { userId_projectId_role: { userId: user.id, projectId: project.id, role: AssignmentRole.REPRESENTATIVE } },
      update: {}, create: { userId: user.id, projectId: project.id, role: AssignmentRole.REPRESENTATIVE },
    });
  }

  const phaseNames = ["Phase 01 Â· Garden release", "Phase 02 Â· City release", "Phase 03 Â· Skyline release"];
  const gardenInventory = {
    // Seed only inventory statuses that do not imply an unseeded booking record.
    // Bookings and cancellations must be created through the transactional workflow.
    statuses: ["AVAILABLE", "AVAILABLE", "AVAILABLE", "AVAILABLE", "AVAILABLE", "BLOCKED", "AVAILABLE", "AVAILABLE", "AVAILABLE", "AVAILABLE", "AVAILABLE", "AVAILABLE", "AVAILABLE", "AVAILABLE", "AVAILABLE", "AVAILABLE", "BLOCKED", "AVAILABLE", "AVAILABLE", "AVAILABLE", "AVAILABLE", "AVAILABLE", "AVAILABLE", "AVAILABLE"] as const,
    configurations: ["2 BHK", "2 BHK", "3 BHK", "2 BHK", "3 BHK", "1 BHK", "3 BHK", "4 BHK"] as const,
    facings: ["North", "East", "South", "West", "North-East"] as const,
    views: ["Garden", "City skyline", "Pool", "Sea glimpse"] as const,
  };

  for (const project of projects) {
    const manager = users.find((user) => user.role === Role.SALES_MANAGER);
    if (!manager) throw new Error("A sales manager seed account is required.");
    await prisma.projectAssignment.upsert({
      where: { userId_projectId_role: { userId: manager.id, projectId: project.id, role: AssignmentRole.MANAGER } },
      update: {}, create: { userId: manager.id, projectId: project.id, role: AssignmentRole.MANAGER },
    });

    const phases = await Promise.all(phaseNames.map((name, index) => prisma.releasePhase.upsert({
      where: { projectId_name: { projectId: project.id, name } },
      update: index === 0 ? { released: true, releasedAt: new Date("2026-12-01T00:00:00Z") } : {},
      create: { projectId: project.id, name, previousCompletionThreshold: index ? 75 : null, released: index === 0, releasedAt: index === 0 ? new Date("2026-12-01T00:00:00Z") : null },
    })));

    const towers = await Promise.all([
      prisma.tower.upsert({
        where: { projectId_code: { projectId: project.id, code: "T2" } },
        update: { name: "Elm", floors: 12, unitsPerFloor: 8 },
        create: { projectId: project.id, code: "T2", name: "Elm", floors: 12, unitsPerFloor: 8 },
      }),
      prisma.tower.upsert({
        where: { projectId_code: { projectId: project.id, code: "T4" } },
        update: { name: "Maple", floors: 10, unitsPerFloor: 10 },
        create: { projectId: project.id, code: "T4", name: "Maple", floors: 10, unitsPerFloor: 10 },
      }),
    ]);

    // Reuse the existing Gardens demo row as Maple's first residence without deleting its database record.
    const legacyUnit = await prisma.unit.findUnique({ where: { projectId_code: { projectId: project.id, code: "aurum-gardens-DEMO-01" } } });
    const firstMapleUnit = await prisma.unit.findUnique({ where: { projectId_code: { projectId: project.id, code: "T4-0101" } } });
    if (legacyUnit && !firstMapleUnit) {
      await prisma.unit.update({
        where: { id: legacyUnit.id },
        data: { code: "T4-0101", towerId: towers[1].id, releasePhaseId: phases[0].id, floor: 1, configuration: "2 BHK", areaSqFt: 852, facing: "South", view: "Sea glimpse" },
      });
    }

    for (const [towerIndex, tower] of towers.entries()) {
      for (let floor = 1; floor <= tower.floors; floor += 1) {
        for (let position = 1; position <= tower.unitsPerFloor; position += 1) {
          const index = (floor - 1) * tower.unitsPerFloor + position - 1;
          const sequence = index + towerIndex + 4;
          const configuration = gardenInventory.configurations[(position - 1 + floor) % gardenInventory.configurations.length];
          const areaBase = configuration === "1 BHK" ? 610 : configuration === "2 BHK" ? 840 : configuration === "3 BHK" ? 1190 : 1540;
          const code = `${tower.code}-${String(floor).padStart(2, "0")}${String(position).padStart(2, "0")}`;
          const phaseIndex = floor <= 4 ? 0 : floor <= 8 ? 1 : 2;
          const areaSqFt = areaBase + ((position % 3) * 12);
          const basePrice = areaBase * (27000 + floor * 450);
          await prisma.unit.upsert({
            where: { projectId_code: { projectId: project.id, code } },
            update: {
              towerId: tower.id,
              releasePhaseId: phases[phaseIndex].id,
              floor,
              configuration,
              areaSqFt,
              facing: gardenInventory.facings[(position + floor) % gardenInventory.facings.length],
              view: gardenInventory.views[(floor + position + towerIndex) % gardenInventory.views.length],
            },
            create: {
              projectId: project.id,
              towerId: tower.id,
              releasePhaseId: phases[phaseIndex].id,
              code,
              floor,
              configuration,
              areaSqFt,
              facing: gardenInventory.facings[(position + floor) % gardenInventory.facings.length],
              view: gardenInventory.views[(floor + position + towerIndex) % gardenInventory.views.length],
              status: gardenInventory.statuses[sequence % gardenInventory.statuses.length],
              basePrice,
              currentPrice: Math.round(basePrice * (1 + floor * 0.002)),
            },
          });
        }
      }
    }
  }
}

main().finally(async () => prisma.$disconnect());
