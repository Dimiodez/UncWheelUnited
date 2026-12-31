import { fixtureRounds } from "./tournamentRounds";
import { describe, expect, it } from "vitest";
import { calculateLeagueTable, createLeagueFixtures, validGameCounts } from "./leaguePhase";

describe("UWU league phase", () => {
  it("creates an equal number of unique matches for every entrant", () => {
    const names = Array.from({ length: 12 }, (_, index) => `P${index + 1}`);
    const fixtures = createLeagueFixtures(names, 5, () => 0.99);
    expect(fixtures).toHaveLength(30);
    names.forEach((name) => expect(fixtures.filter((fixture) => fixture.home === name || fixture.away === name)).toHaveLength(5));
  });

  it("only offers even game counts for an odd number of entrants", () => {
    expect(validGameCounts(9)).toEqual([2, 4, 6, 8]);
  });

  it("ranks the combined table by points and goal difference", () => {
    const names = ["A", "B", "C", "D"];
    const fixtures = createLeagueFixtures(names, 3, () => 0.99);
    fixtures.forEach((fixture) => { fixture.homeScore = "2"; fixture.awayScore = "0"; });
    const table = calculateLeagueTable(names, fixtures);
    expect(table[0].points).toBeGreaterThanOrEqual(table[1].points);
    expect(table[0].goalDifference).toBeGreaterThanOrEqual(table[1].goalDifference);
  });

  it("schedules a six-player league across the five actual rounds", () => {
    const names = ["A", "B", "C", "D", "E", "F"];
    const fixtures = createLeagueFixtures(names, 5, () => 0.99);
    const rounds = fixtureRounds(fixtures, names);
    expect(rounds.map(round => round.number)).toEqual([1, 2, 3, 4, 5]);
    for (const round of rounds) {
      expect(round.byes).toEqual([]);
      expect(round.matches).toHaveLength(3);
      expect(new Set(round.matches.flatMap(match => [match.home, match.away])).size).toBe(6);
    }
  });

  it("keeps fixture identity and scores when working out rounds for an older schedule", () => {
    const names = ["A", "B", "C", "D", "E", "F"];
    const fixtures = names.flatMap((home, index) => names.slice(index + 1).map(away => ({
      id: home + away, home, away, homeScore: "0", awayScore: "2",
    })));
    const rounds = fixtureRounds(fixtures, names);
    expect(rounds.map(round => round.matches.length)).toEqual([3, 3, 3, 3, 3]);
    expect(rounds[0].matches).toContain(fixtures[0]);
    expect(new Set(rounds.flatMap(round => round.matches))).toEqual(new Set(fixtures));
    expect(rounds.every(round => round.scored === 3)).toBe(true);
  });

  it("handles odd and even partial schedules without playing two opponents in a round", () => {
    for (let count = 3; count <= 18; count += 1) {
      const names = Array.from({ length: count }, (_, index) => String(index));
      for (const games of validGameCounts(count)) {
        const fixtures = createLeagueFixtures(names, games, () => 0.99);
        expect(fixtures).toHaveLength(count * games / 2);
        for (const name of names) expect(fixtures.filter(match => match.home === name || match.away === name)).toHaveLength(games);
        const rounds = fixtureRounds(fixtures, names);
        for (const round of rounds) {
          const playing = round.matches.flatMap(match => [match.home, match.away]);
          expect(new Set(playing).size).toBe(playing.length);
          expect(playing.length + round.byes.length).toBe(count);
        }
      }
    }
  });
});
