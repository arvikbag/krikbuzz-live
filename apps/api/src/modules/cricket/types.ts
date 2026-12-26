export type WicketType = "BOWLED" | "CAUGHT" | "LBW" | "RUN_OUT" | "STUMPED" | "HIT_WICKET";
export type ExtraType = "WIDE" | "NO_BALL" | "BYE" | "LEG_BYE";

export type Outcome =
  | { kind: "RUNS"; runs: number } // 0,1,2,3,4,6 off the bat
  | { kind: "WICKET"; wicketType: WicketType; bowlerCredited: boolean; runsOffBat?: number }
  | { kind: "WIDE"; extraRuns?: number } // additional wide runs beyond the penalty 1
  | { kind: "NO_BALL"; runsOffBat?: number }
  | { kind: "BYE"; runs: number }
  | { kind: "LEG_BYE"; runs: number };

export interface BatterState {
  playerId: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
  dismissal?: string;
}

export interface BowlerState {
  playerId: string;
  balls: number; // legal balls
  runs: number; // runs charged to bowler (excludes byes/leg-byes)
  wickets: number;
  maidens: number;
}

export interface PartnershipState {
  batter1Id: string;
  batter2Id: string;
  runs: number;
  balls: number;
  wicketNumber: number;
}

export interface InningsState {
  number: number;
  battingTeamId: string;
  bowlingTeamId: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  batters: Record<string, BatterState>;
  bowlers: Record<string, BowlerState>;
  partnership: PartnershipState;
  completed: boolean;
  /** runs charged to the current bowler this over (for maiden detection) */
  overBowlerRuns: number;
  /** bowler who bowled the previous over (cannot bowl consecutive overs) */
  prevOverBowlerId: string | null;
}

export interface MatchEngineState {
  matchId: string;
  oversLimit: number;
  ballsPerOver: number;
  maxBallsPerBowler: number;
  innings: InningsState[];
  currentInnings: number;
  target: number | null;
  status: "LIVE" | "INNINGS_BREAK" | "COMPLETED";
  result: string | null;
  seq: number; // last applied delivery sequence number
  battingOrder: Record<string, string[]>; // teamId -> playerIds in batting order
  bowlingOrder: Record<string, string[]>; // teamId -> playerIds (bowling rotation pool)
  nextBatterIdx: Record<string, number>; // teamId -> next index into battingOrder
}

export interface DeliveryRecord {
  seq: number;
  innings: number;
  overNumber: number;
  ballNumber: number;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  runsOffBat: number;
  extraType: ExtraType | null;
  extraRuns: number;
  totalRuns: number;
  isWicket: boolean;
  wicketType: WicketType | null;
  bowlerCredited: boolean;
  isLegal: boolean;
  batterOutId: string | null;
}

export type EngineEvent = "WICKET" | "OVER_COMPLETE" | "INNINGS_COMPLETE" | "MATCH_COMPLETE" | "CHASE_COMPLETE";

export interface ApplyResult {
  state: MatchEngineState;
  delivery: DeliveryRecord;
  events: EngineEvent[];
}
