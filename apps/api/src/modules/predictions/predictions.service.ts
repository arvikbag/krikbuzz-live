import { Prisma, QuestionType } from "@prisma/client";
import { prisma } from "../../config/db";
import { ApiError } from "../../middleware/error";

export async function listQuestions(matchId: string) {
  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match) throw new ApiError(404, "NOT_FOUND", "Match not found");
  return prisma.predictionQuestion.findMany({
    where: { matchId },
    include: { result: true, _count: { select: { predictions: true } } },
    orderBy: { id: "asc" },
  });
}

/**
 * Submit a prediction. Server-side validation + locking:
 * - question must be OPEN and before locksAt
 * - answer must be one of the configured options
 * - one prediction per user per question (unique constraint → 409)
 */
export async function submitPrediction(userId: string, questionId: string, answer: string) {
  const question = await prisma.predictionQuestion.findUnique({ where: { id: questionId } });
  if (!question) throw new ApiError(404, "NOT_FOUND", "Prediction question not found");
  if (question.status !== "OPEN") throw new ApiError(409, "LOCKED", "This prediction question is locked");
  if (question.locksAt && question.locksAt < new Date()) {
    throw new ApiError(409, "LOCKED", "This prediction question has locked");
  }
  const options = question.options as string[];
  if (Array.isArray(options) && options.length > 0 && !options.includes(answer)) {
    throw new ApiError(400, "INVALID_ANSWER", `Answer must be one of: ${options.join(", ")}`);
  }

  try {
    const prediction = await prisma.userPrediction.create({
      data: { userId, questionId, matchId: question.matchId, answer },
    });
    await prisma.leaderboardEntry.update({
      where: { userId },
      data: { totalPredictions: { increment: 1 } },
    });
    return prediction;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new ApiError(409, "DUPLICATE", "You have already submitted a prediction for this question");
    }
    throw err;
  }
}

function totalRangeBucket(runs: number): string {
  if (runs < 140) return "Under 140";
  if (runs < 160) return "140-159";
  if (runs < 180) return "160-179";
  if (runs < 200) return "180-199";
  return "200+";
}

function wicketsBucket(wickets: number): string {
  if (wickets < 10) return "Under 10";
  if (wickets <= 13) return "10-13";
  if (wickets <= 16) return "14-16";
  return "17+";
}

/** Derive the correct answer for every question type from final match state. */
export async function deriveCorrectAnswers(matchId: string): Promise<Map<QuestionType, string>> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: { teamA: true, teamB: true, innings: { orderBy: { inningsNumber: "asc" } } },
  });
  if (!match) throw new ApiError(404, "NOT_FOUND", "Match not found");

  const answers = new Map<QuestionType, string>();
  const inn2 = match.innings[1];
  if (inn2) {
    const winnerId = inn2.runs >= (match.target ?? Infinity) ? inn2.battingTeamId : inn2.bowlingTeamId;
    const winner = winnerId === match.teamA.id ? match.teamA : match.teamB;
    answers.set(QuestionType.WINNER, winner.shortName);
  }
  const inn1 = match.innings[0];
  if (inn1) answers.set(QuestionType.TOTAL_RANGE, totalRangeBucket(inn1.runs));

  const topScorer = await prisma.batterStatistics.findFirst({
    where: { matchId },
    include: { player: true },
    orderBy: { runs: "desc" },
  });
  if (topScorer) answers.set(QuestionType.TOP_SCORER, topScorer.player.name);

  const totalWickets = match.innings.reduce((a, i) => a + i.wickets, 0);
  answers.set(QuestionType.TOTAL_WICKETS, wicketsBucket(totalWickets));
  return answers;
}

/**
 * Score all predictions for a completed match. Idempotent:
 * - PredictionResult is created once per question (unique)
 * - points are only awarded where pointsAwarded IS NULL
 * - all writes happen in a single transaction per question
 */
export async function scoreMatch(matchId: string): Promise<{ scored: number; pointsAwarded: number }> {
  const answers = await deriveCorrectAnswers(matchId);
  const questions = await prisma.predictionQuestion.findMany({ where: { matchId } });
  let scored = 0;
  let pointsAwarded = 0;

  for (const question of questions) {
    const correct = answers.get(question.type);
    if (!correct) continue;
    const options = question.options as string[];
    const correctAnswer = options.includes(correct) ? correct : "Other";

    await prisma.$transaction(async (tx) => {
      const existing = await tx.predictionResult.findUnique({ where: { questionId: question.id } });
      if (existing) return; // already scored — idempotent
      await tx.predictionResult.create({ data: { questionId: question.id, correctAnswer } });
      await tx.predictionQuestion.update({ where: { id: question.id }, data: { status: "SCORED" } });

      const correctPredictions = await tx.userPrediction.findMany({
        where: { questionId: question.id, answer: correctAnswer, pointsAwarded: null },
      });
      for (const p of correctPredictions) {
        await tx.userPrediction.update({ where: { id: p.id }, data: { pointsAwarded: question.points } });
        await tx.user.update({ where: { id: p.userId }, data: { points: { increment: question.points } } });
        await tx.leaderboardEntry.update({
          where: { userId: p.userId },
          data: { points: { increment: question.points }, correctCount: { increment: 1 } },
        });
        pointsAwarded += question.points;
      }
      scored += 1;
    });
  }
  return { scored, pointsAwarded };
}

export async function getMatchLeaderboard(matchId: string) {
  const rows = await prisma.userPrediction.groupBy({
    by: ["userId"],
    where: { matchId, pointsAwarded: { not: null } },
    _sum: { pointsAwarded: true },
    _count: { _all: true },
  });
  const users = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.userId) } } });
  const byId = new Map(users.map((u) => [u.id, u]));
  return rows
    .map((r) => ({
      user: byId.get(r.userId),
      points: r._sum.pointsAwarded ?? 0,
      predictions: r._count._all,
    }))
    .sort((a, b) => b.points - a.points || (a.user?.username ?? "").localeCompare(b.user?.username ?? ""));
}
