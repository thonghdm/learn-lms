export type LocalizedPersonality = Record<"vi" | "en" | "zh-TW", string>;
export type PersonalityAnswer = {
  itemId: string;
  score: number;
  revision: number;
};
export type PersonalityAttempt = {
  id: string;
  name: LocalizedPersonality;
  items: { id: string; prompt: LocalizedPersonality }[];
  answers: PersonalityAnswer[];
};
export type PersonalityHistoryItem = {
  id: string;
  personalityType: string;
  attempt: { completedAt: string };
};
export type PersonalityOverview = {
  available: boolean;
  canStart: boolean;
  invite: boolean;
  state: "NOT_STARTED" | "DEFERRED" | "DECLINED" | "IN_PROGRESS" | "COMPLETED";
  currentAttemptId: string | null;
  shareAggregates: boolean;
  latest: {
    completedAt: string;
    result: { id: string; personalityType: string };
  } | null;
};
