/** Client-side response types for REST endpoints. Socket payload types come from @krikbuzz/shared. */

export interface TeamRef {
  id: string;
  name: string;
  shortName: string;
  color?: string | null;
}

export interface PlayerRef {
  id: string;
  name: string;
}

export interface ScoreSnapshot {
  battingTeam: TeamRef;
  bowlingTeam: TeamRef;
  runs: number;
  wickets: number;
  overs: string;
  legalBalls: number;
  runRate: number;
  target: number | null;
  requiredRunRate: number | null;
  innings: number;
  status: string;
}

export interface MatchSummary {
  id: string;
  format: string;
  oversLimit: number;
  status: "UPCOMING" | "LIVE" | "COMPLETED";
  venue: string | null;
  startsAt: string | null;
  tossInfo: string | null;
  result: string | null;
  target: number | null;
  currentInnings: number;
  teamA: TeamRef;
  teamB: TeamRef;
  score: MatchScoreSummary | null;
}

export interface MatchScoreSummary {
  runs: number;
  wickets: number;
  overs: string;
  legalBalls: number;
  runRate: number;
  battingTeamId: string;
}

export interface MatchDetail extends Omit<MatchSummary, "score"> {
  innings: { inningsNumber: number; runs: number; wickets: number; legalBalls: number; completed: boolean; battingTeamId: string }[];
  simulatorOn: boolean;
}

export interface ScorecardBatter {
  player: PlayerRef;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
  dismissal: string | null;
  strikeRate: number;
}

export interface ScorecardBowler {
  player: PlayerRef;
  overs: string;
  balls: number;
  runs: number;
  wickets: number;
  maidens: number;
  economy: number;
}

export interface ScorecardInnings {
  inningsNumber: number;
  battingTeam: TeamRef;
  bowlingTeam: TeamRef;
  runs: number;
  wickets: number;
  overs: string;
  completed: boolean;
  batters: ScorecardBatter[];
  bowlers: ScorecardBowler[];
  fallOfWickets: { id: string; batterOutId: string; bowlerId: string | null; type: string; scoreAtFall: number; overNumber: number }[];
  partnerships: { id: string; wicketNumber: number; batter1Id: string; batter2Id: string; runs: number; balls: number }[];
}

export interface CommentaryItem {
  id: string;
  matchId: string;
  deliveryId: string | null;
  text: string;
  source: string;
  createdAt: string;
}

export interface StatsPayload {
  currentInnings: number;
  perOver: { over: number; runs: number; cumulative: number; runRate: number; requiredRunRate: number | null }[];
  fallOfWickets: { over: number; score: number; batterOutId: string; type: string }[];
  partnerships: { id: string; wicketNumber: number; batter1Id: string; batter2Id: string; runs: number; balls: number }[];
  projectedScore: number;
  recentForm: unknown;
  runRate: number;
  requiredRunRate: number | null;
  target: number | null;
  oversRemaining: string;
}

export interface QuestionOption {
  id: string;
  matchId: string;
  type: string;
  question: string;
  options: string[];
  points: number;
  locksAt: string | null;
  status: "OPEN" | "LOCKED" | "SETTLED" | string;
  result: { correctAnswer: string } | null;
  _count: { predictions: number };
}

export interface AiPrediction {
  teamA: TeamRef & { prob: number };
  teamB: TeamRef & { prob: number };
  projectedScore: number;
  projectedTeam: string;
  factors: string[];
  confidence: number;
  modelVersion: string;
  computedAt: string;
  explanation: string | null;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  body: string;
  status: string;
  createdAt: string;
  user: { id: string; username: string; avatarUrl: string | null };
}

export interface LeaderboardRow {
  rank: number;
  userId: string;
  username: string;
  avatarUrl: string | null;
  points: number;
  correctCount: number;
  totalPredictions: number;
  matchesPlayed: number;
  accuracy: number;
}

export interface MyPrediction {
  id: string;
  answer: string;
  pointsAwarded: number | null;
  createdAt: string;
  question: QuestionOption & { match: { id: string; teamA: TeamRef; teamB: TeamRef } };
}

export interface AskAnswer {
  answer: string;
  source: string;
}
