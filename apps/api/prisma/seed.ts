/**
 * Krikbuzz Live seed — demo match "demo" (India vs Australia, T20),
 * teams, players, prediction questions, demo + admin users.
 * Idempotent: safe to re-run.
 */
import { PrismaClient, QuestionType } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const INDIA = [
  ["Rohit Sharma", "BATSMAN"],
  ["Shubman Gill", "BATSMAN"],
  ["Virat Kohli", "BATSMAN"],
  ["Suryakumar Yadav", "BATSMAN"],
  ["Rishabh Pant", "WICKET_KEEPER"],
  ["Hardik Pandya", "ALL_ROUNDER"],
  ["Axar Patel", "ALL_ROUNDER"],
  ["Kuldeep Yadav", "BOWLER"],
  ["Jasprit Bumrah", "BOWLER"],
  ["Arshdeep Singh", "BOWLER"],
  ["Mohammed Siraj", "BOWLER"],
] as const;

const AUSTRALIA = [
  ["Travis Head", "BATSMAN"],
  ["David Warner", "BATSMAN"],
  ["Mitchell Marsh", "ALL_ROUNDER"],
  ["Glenn Maxwell", "ALL_ROUNDER"],
  ["Marcus Stoinis", "ALL_ROUNDER"],
  ["Tim David", "BATSMAN"],
  ["Alex Carey", "WICKET_KEEPER"],
  ["Pat Cummins", "BOWLER"],
  ["Mitchell Starc", "BOWLER"],
  ["Adam Zampa", "BOWLER"],
  ["Josh Hazlewood", "BOWLER"],
] as const;

async function upsertTeam(name: string, shortName: string, color: string, players: readonly (readonly [string, string])[]) {
  const team = await prisma.team.upsert({
    where: { shortName },
    update: { name, color },
    create: { name, shortName, color },
  });
  for (let i = 0; i < players.length; i++) {
    const [pName, role] = players[i];
    const existing = await prisma.player.findFirst({ where: { teamId: team.id, name: pName } });
    if (!existing) {
      await prisma.player.create({ data: { name: pName, teamId: team.id, role, battingOrder: i + 1 } });
    }
  }
  return team;
}

async function upsertUser(email: string, username: string, password: string, role: "USER" | "ADMIN") {
  const passwordHash = await bcrypt.hash(password, 10);
  return prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, username, passwordHash, role },
  });
}

async function main() {
  const ind = await upsertTeam("India", "IND", "#2563eb", INDIA);
  const aus = await upsertTeam("Australia", "AUS", "#f59e0b", AUSTRALIA);

  const admin = await upsertUser("admin@krikbuzz.live", "admin", "Admin123!", "ADMIN");
  const demoUser = await upsertUser("demo@krikbuzz.live", "demo_fan", "Demo123!", "USER");
  await prisma.leaderboardEntry.upsert({
    where: { userId: admin.id },
    update: {},
    create: { userId: admin.id },
  });
  await prisma.leaderboardEntry.upsert({
    where: { userId: demoUser.id },
    update: {},
    create: { userId: demoUser.id },
  });

  // Demo match — id must be exactly "demo"
  const match = await prisma.match.upsert({
    where: { id: "demo" },
    update: {},
    create: {
      id: "demo",
      teamAId: ind.id,
      teamBId: aus.id,
      format: "T20",
      oversLimit: 20,
      status: "LIVE",
      venue: "Eden Gardens, Kolkata",
      startsAt: new Date(),
      tossInfo: "India won the toss and elected to bat",
      simulatorOn: true,
    },
  });

  // Initialise innings 1 if not present
  const innings = await prisma.innings.findFirst({ where: { matchId: match.id, inningsNumber: 1 } });
  if (!innings) {
    const batters = await prisma.player.findMany({ where: { teamId: ind.id }, orderBy: { battingOrder: "asc" } });
    const bowlers = await prisma.player.findMany({ where: { teamId: aus.id }, orderBy: { battingOrder: "asc" } });
    await prisma.innings.create({
      data: {
        matchId: match.id,
        inningsNumber: 1,
        battingTeamId: ind.id,
        bowlingTeamId: aus.id,
        strikerId: batters[0].id,
        nonStrikerId: batters[1].id,
        bowlerId: bowlers[0].id,
      },
    });
    for (const p of batters) {
      await prisma.batterStatistics.create({ data: { matchId: match.id, playerId: p.id } });
    }
    for (const p of bowlers) {
      await prisma.bowlerStatistics.create({ data: { matchId: match.id, playerId: p.id } });
    }
    await prisma.partnership.create({
      data: {
        matchId: match.id,
        inningsId: (await prisma.innings.findFirstOrThrow({ where: { matchId: match.id, inningsNumber: 1 } })).id,
        wicketNumber: 1,
        batter1Id: batters[0].id,
        batter2Id: batters[1].id,
      },
    });
  }

  // Prediction questions (recreated if missing)
  const questions = [
    {
      type: QuestionType.WINNER,
      question: "Who will win the match?",
      options: ["IND", "AUS"],
      points: 10,
    },
    {
      type: QuestionType.TOTAL_RANGE,
      question: "First innings total?",
      options: ["Under 140", "140-159", "160-179", "180-199", "200+"],
      points: 5,
    },
    {
      type: QuestionType.TOP_SCORER,
      question: "Top scorer of the match?",
      options: ["Rohit Sharma", "Virat Kohli", "Travis Head", "Glenn Maxwell", "Other"],
      points: 8,
    },
    {
      type: QuestionType.TOTAL_WICKETS,
      question: "Total wickets in the match?",
      options: ["Under 10", "10-13", "14-16", "17+"],
      points: 5,
    },
  ];
  for (const q of questions) {
    const existing = await prisma.predictionQuestion.findFirst({
      where: { matchId: match.id, type: q.type },
    });
    if (!existing) {
      await prisma.predictionQuestion.create({ data: { ...q, matchId: match.id, options: q.options } });
    }
  }

  // A couple of upcoming fixtures for the home page
  const fixtures: [string, string, string, number][] = [
    ["ENG", "NZ", "Lord's, London", 2],
    ["PAK", "SA", "Gaddafi Stadium, Lahore", 5],
  ];
  for (const [a, b, venue, days] of fixtures) {
    const t1 = await prisma.team.upsert({ where: { shortName: a }, update: {}, create: { name: a === "ENG" ? "England" : "Pakistan", shortName: a } });
    const t2 = await prisma.team.upsert({ where: { shortName: b }, update: {}, create: { name: b === "NZ" ? "New Zealand" : "South Africa", shortName: b } });
    const id = `upcoming-${a.toLowerCase()}-${b.toLowerCase()}`;
    await prisma.match.upsert({
      where: { id },
      update: {},
      create: {
        id,
        teamAId: t1.id,
        teamBId: t2.id,
        format: "T20",
        oversLimit: 20,
        status: "UPCOMING",
        venue,
        startsAt: new Date(Date.now() + days * 24 * 3600 * 1000),
      },
    });
    const existingQ = await prisma.predictionQuestion.findFirst({ where: { matchId: id, type: QuestionType.WINNER } });
    if (!existingQ) {
      await prisma.predictionQuestion.create({
        data: {
          matchId: id,
          type: QuestionType.WINNER,
          question: "Who will win the match?",
          options: [a, b],
          points: 10,
        },
      });
    }
  }

  console.log("Seed complete. Demo match id:", match.id);
  console.log("Test accounts: admin@krikbuzz.live / Admin123!  ·  demo@krikbuzz.live / Demo123!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
