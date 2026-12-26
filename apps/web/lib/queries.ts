"use client";

import { useQuery } from "@tanstack/react-query";
import { apiGet } from "./api";
import type {
  AiPrediction,
  ChatMessage,
  CommentaryItem,
  LeaderboardRow,
  MatchDetail,
  MatchSummary,
  MyPrediction,
  QuestionOption,
  ScorecardInnings,
  StatsPayload,
} from "./types";

/** Central server-state hooks. Every number shown in the UI comes from one of these endpoints. */

export const useMatches = () =>
  useQuery({ queryKey: ["matches"], queryFn: () => apiGet<MatchSummary[]>("/matches"), refetchInterval: 15_000 });

export const useMatch = (matchId: string) =>
  useQuery({ queryKey: ["match", matchId], queryFn: () => apiGet<MatchDetail>(`/matches/${matchId}`) });

export const useScorecard = (matchId: string) =>
  useQuery({ queryKey: ["scorecard", matchId], queryFn: () => apiGet<ScorecardInnings[]>(`/matches/${matchId}/scorecard`) });

export const useCommentary = (matchId: string) =>
  useQuery({
    queryKey: ["commentary", matchId],
    queryFn: () => apiGet<{ items: CommentaryItem[]; total: number }>(`/matches/${matchId}/commentary?page=1`),
  });

export const useStats = (matchId: string) =>
  useQuery({ queryKey: ["stats", matchId], queryFn: () => apiGet<StatsPayload>(`/matches/${matchId}/stats`), refetchInterval: 10_000 });

export const useQuestions = (matchId: string) =>
  useQuery({ queryKey: ["predictions", matchId], queryFn: () => apiGet<QuestionOption[]>(`/matches/${matchId}/predictions`) });

export const useAiPrediction = (matchId: string) =>
  useQuery({
    queryKey: ["ai-predictions", matchId],
    queryFn: () => apiGet<AiPrediction>(`/matches/${matchId}/ai-predictions`),
    refetchInterval: 15_000,
    retry: 2,
  });

export const useChat = (matchId: string) =>
  useQuery({
    queryKey: ["chat", matchId],
    queryFn: () => apiGet<{ items: ChatMessage[]; total: number }>(`/matches/${matchId}/chat`),
  });

export const useMatchLeaderboard = (matchId: string) =>
  useQuery({ queryKey: ["match-leaderboard", matchId], queryFn: () => apiGet<LeaderboardRow[]>(`/matches/${matchId}/leaderboard`) });

export const useGlobalLeaderboard = () =>
  useQuery({ queryKey: ["leaderboard"], queryFn: () => apiGet<LeaderboardRow[]>("/leaderboard") });

export const useMyPredictions = (enabled: boolean) =>
  useQuery({ queryKey: ["my-predictions"], queryFn: () => apiGet<MyPrediction[]>("/users/me/predictions"), enabled });
