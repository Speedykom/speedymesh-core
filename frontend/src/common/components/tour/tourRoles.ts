import type { ComponentType } from 'react';
import type { TFunction } from 'i18next';
import type { Step, TourData } from 'react-joyride';
import type {
  TourGroup,
  TourModalRequest,
  TourTask,
} from '@/common/redux/TourSlice';
import type { HomeLayout } from './homeLayout';
import { SUPER_ADMIN_TOUR } from './superAdminTour';
import { ORG_ADMIN_TOUR } from './orgAdminTour';
import { TEAM_ADMIN_TOUR } from './teamAdminTour';
import { STANDARD_USER_TOUR } from './standardUserTour';

type IconComponent = ComponentType<{ className?: string }>;

/** What a step needs the real page to show before it is spotlighted. */
export type PageStateOptions = {
  modal?: TourModalRequest;
  filterOpen?: boolean;
  tab?: string;
  /** The step of the open create window to show (SPEED-2095). */
  windowStep?: number;
};

/** The `before` hook of a step: sets the page state it asks for, then waits
 * for the step's own target to exist. Built by the tour engine. */
export type WithPageState = (
  opts: PageStateOptions
) => (data: TourData) => Promise<void>;

/** Extra help shown on a step while the assistant walks someone through a
 * real form (never during the look-only tour). */
export type InteractiveStepData = {
  /** The step points at the real button that starts the task: clicking it
   * moves the tour on, so the card never stays on a step that is done. */
  advanceOnTargetClick?: boolean;
  interactiveHint?: string;
  getValidationError?: () => string | null;
};

export type TourSuggestion = {
  labelKey: string;
  /** Always English: the assistant matches against the English tour steps. */
  question: string;
};

export type TourCompletion = {
  titleKey: string;
  subtitleKey: string;
  doneKey: string;
  /** One line per page of the full tour. */
  recap: { icon: IconComponent; labelKey: string }[];
  /** The one thing offered once the full tour is over. */
  action?: { icon: IconComponent; labelKey: string; href: string };
};

/**
 * Everything one role's guided tour is made of. The tour engine
 * (GuidedTour.tsx), the "Take a tour" entry, the question window and the
 * completion screen only read this, so giving another role a tour means
 * writing its definition and registering it in TOURS below, not changing them.
 */
export type RoleTour = {
  /** The realm role this tour is for. */
  role: string;
  /** The pages of the full tour, in the order they are visited. */
  groups: TourGroup[];
  /** The route of each page. */
  paths: Partial<Record<TourGroup, string>>;
  /** Other routes that count as a page of the tour (login lands on /home,
   * which shows the dashboard where the home page is the dashboard: see
   * aliasHolds). */
  aliasPaths?: Record<string, TourGroup>;
  /** Bump when the steps change meaningfully: it resets the "seen" flag, so
   * people who saw an older tour are offered the new one. */
  version: number;
  storageKeys: {
    /** localStorage: the version of the tour the person has seen. */
    seen: string;
    /** sessionStorage: lets a tour survive an accidental page refresh. */
    resume: string;
    /** localStorage: the "look for it here" callout has been shown. */
    skipCallout: string;
    /** localStorage: the "Take a tour" menu entry has been opened. */
    entry: string;
  };
  /** The translation key of every step title, per page, in step order. The
   * assistant only says which step answers a question; the sentence is built
   * from these keys, so it follows the interface language. */
  stepTitleKeys: Partial<Record<TourGroup, string[]>>;
  buildSteps: (
    t: TFunction,
    withPageState: WithPageState
  ) => Partial<Record<TourGroup, Step[]>>;
  /** For a task the assistant walks someone through: which page, and which of
   * its steps in which order (not always the order of the look-only tour). */
  taskOrder: Partial<
    Record<
      TourTask,
      {
        group: TourGroup;
        indices: number[];
        /** The task fills in a create window. Such a walkthrough is not
         * brought back after a refresh: the window and what was typed in it
         * are gone. A task on the page itself, like inviting a member, is. */
        window?: boolean;
      }
    >
  >;
  interactiveStepData: (
    t: TFunction
  ) => Partial<Record<TourTask, Record<number, InteractiveStepData>>>;
  /** Whether people with this role can ask the tour assistant a question.
   * Without it, the guide window only offers the tour itself. */
  hasAssistant: boolean;
  suggestions: TourSuggestion[];
  /** Texts of the guide window that depend on what the tour covers. */
  guide: { fullTourDescriptionKey: string; thisPageUnavailableKey: string };
  completion: TourCompletion;
};

/** The tours that exist, by realm role. A role that is not here has none. */
const TOURS: Record<string, RoleTour> = {
  [SUPER_ADMIN_TOUR.role]: SUPER_ADMIN_TOUR,
  [ORG_ADMIN_TOUR.role]: ORG_ADMIN_TOUR,
  [TEAM_ADMIN_TOUR.role]: TEAM_ADMIN_TOUR,
  [STANDARD_USER_TOUR.role]: STANDARD_USER_TOUR,
};

/** The tour of a role, or null when that role has no tour. */
export function tourForRole(role: string | undefined | null): RoleTour | null {
  return (role && TOURS[role]) || null;
}

/**
 * Whether a route that stands for a page of the tour really shows it on this
 * deployment. /home shows the dashboard only where the home page is the
 * dashboard; where it is the workspace landing page (home layout 'workspace'), /home has none of
 * the dashboard's cards, so it is not a page of any tour and the tour waits for
 * the real dashboard.
 */
export function aliasHolds(pathname: string, homeLayout: HomeLayout): boolean {
  return pathname !== '/home' || homeLayout === 'dashboard';
}

/** The page of the tour a route belongs to, or null. */
export function groupForPath(
  tour: RoleTour | null,
  pathname: string,
  /** What /home shows on this deployment (see homeLayout.ts). */
  homeLayout: HomeLayout = 'dashboard'
): TourGroup | null {
  if (!tour) return null;
  const alias = tour.aliasPaths?.[pathname];
  if (alias && aliasHolds(pathname, homeLayout)) return alias;
  return tour.groups.find((group) => tour.paths[group] === pathname) ?? null;
}

/** The route of a page of the tour. */
export function pathOfGroup(
  tour: RoleTour,
  group: TourGroup
): string | undefined {
  return tour.paths[group];
}

/** The page the full tour goes on to after this one, if any. */
export function nextGroup(tour: RoleTour, group: TourGroup): TourGroup | null {
  return tour.groups[tour.groups.indexOf(group) + 1] ?? null;
}

/** The page the full tour came from before this one, if any. */
export function prevGroup(tour: RoleTour, group: TourGroup): TourGroup | null {
  const index = tour.groups.indexOf(group);
  return index > 0 ? tour.groups[index - 1] : null;
}

/** The title key of one step, or null for a step the tour does not know. */
export function stepTitleKey(
  tour: RoleTour,
  group: TourGroup,
  stepIndex: number
): string | null {
  return tour.stepTitleKeys[group]?.[stepIndex] ?? null;
}
