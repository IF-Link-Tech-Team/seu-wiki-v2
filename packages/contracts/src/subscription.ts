import type { ActivitySchedule } from "./site.ts";
import type { PublishedAtPrecision } from "./time.ts";

export interface SubscriptionColumn {
  name: string;
  topics: string[];
  groupId?: string;
}

export interface SubscriptionPresentation {
  view: "columns" | "timeline";
  columns: [SubscriptionColumn, SubscriptionColumn];
}

export interface SubscriptionProfile {
  presentation?: SubscriptionPresentation;
  degree: string;
  college: string;
  enrollmentYear: string;
  international: string;
  interests: string[];
  publishers: string[];
  types: string[];
  identityNotices: boolean;
  mode?: "interest" | "identity_all";
  followOwnCollege?: boolean;
  /** 关注的学院（除所在学院外）：这些学院发布的通知、以及面向这些学院的通知都进入订阅流。 */
  followColleges?: string[];
  topicGroups?: string[];
  excludedTypes?: string[];
  excludedLocations?: string[];
}

export interface SubscriptionEvidence { tag: string; field: string; quote: string; ruleId?: string }
export interface SubscriptionAnnotation {
  primaryTopics?: string[];
  relatedTopics?: string[];
  version: string;
  topics: string[];
  publishers: string[];
  types: string[];
  actions: string[];
  locations: string[];
  formats: string[];
  audience: { degrees: string[]; colleges: string[]; years: string[]; internationalOnly: boolean; schoolwide: boolean; staffOnly: boolean };
  deadline: string | null;
  evidence: SubscriptionEvidence[];
  warnings: string[];
}
export interface SubscriptionItem {
  id: string;
  title: string;
  summary: string | null;
  source: string;
  publishedAt: string;
  publishedAtPrecision?: PublishedAtPrecision;
  selected?: boolean;
  score?: number | null;
  activitySchedule?: ActivitySchedule;
  annotation: SubscriptionAnnotation;
  lane: "matched" | "possible" | "excluded";
  reasons: string[];
}
export interface SubscriptionResponse {
  version: string;
  profile: SubscriptionProfile;
  asOf: string;
  from: string | null;
  to: string | null;
  total: number;
  counts: Record<SubscriptionItem["lane"], number>;
  items: SubscriptionItem[];
  page: number;
  pageCount: number;
  pagination?: "items" | "days";
  dayCounts?: Record<string, number>;
  upcoming?: Array<{ item: SubscriptionItem; deadline: string }>;
  quality: { noTopics: number; unknownAudience: number; missingSummary: number };
}
