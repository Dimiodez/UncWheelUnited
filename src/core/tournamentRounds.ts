import "./round-schedule.js";
import type { ReactElement } from "react";

type Match = { id: string; home: string; away: string; homeScore: string | number; awayScore: string | number; round?: number };
type Round<T> = { number: number; matches: T[]; byes: string[]; scored: number };
type Update = (id: string, side: "home" | "away", score: string) => void;

declare global {
  var UFLTournaments: {
    fixtureRounds<T extends Match>(matches: T[], entrants?: string[]): Round<T>[];
    attachRounds<T extends Match>(matches: T[], entrants: string[]): (T & { round: number })[];
    leagueFixtures<T extends Match>(entrants: string[], games: number, makeFixture: (home: number, away: number) => T): (T & { round: number })[];
    scoreRoundLayout<T extends Match>(runtime: typeof import("react/jsx-runtime"), matches: T[], entrants: string[], updateScore: Update, rowClass: string): ReactElement;
  };
}

export const { fixtureRounds, attachRounds, leagueFixtures, scoreRoundLayout } = globalThis.UFLTournaments;
