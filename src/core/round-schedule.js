(() => {
  "use strict";

  const pairKey = (home, away) => JSON.stringify(home < away ? [home, away] : [away, home]);
  const scoreEntered = (match) => match.homeScore != null && match.homeScore !== "" && match.awayScore != null && match.awayScore !== "";

  function roundRobin(entrants) {
    const rotation = [...entrants];
    if (rotation.length < 2) return [];
    if (rotation.length % 2) rotation.push(null);
    const rounds = [];
    for (let round = 0; round < rotation.length - 1; round += 1) {
      const pairings = [];
      for (let index = 0; index < rotation.length / 2; index += 1) {
        const first = rotation[index];
        const second = rotation[rotation.length - index - 1];
        if (first !== null && second !== null) pairings.push(round % 2 ? [second, first] : [first, second]);
      }
      rounds.push(pairings);
      rotation.splice(1, 0, rotation.pop());
    }
    return rounds;
  }

  function recordedRounds(matches) {
    if (!matches.every(match => Number.isInteger(match.round) && match.round > 0 && match.round <= matches.length)) return null;
    const rounds = new Map();
    for (const match of matches) {
      if (!rounds.has(match.round)) rounds.set(match.round, { matches: [], playing: new Set() });
      const round = rounds.get(match.round);
      if (round.playing.has(match.home) || round.playing.has(match.away)) return null;
      round.matches.push(match);
      round.playing.add(match.home).add(match.away);
    }
    return [...rounds.entries()].sort(([a], [b]) => a - b).map(([number, round]) => ({ number, ...round }));
  }

  function legacyRounds(matches, names) {
    const byPair = new Map();
    for (const match of matches) {
      const key = pairKey(match.home, match.away);
      if (!byPair.has(key)) byPair.set(key, []);
      byPair.get(key).push(match);
    }
    const passes = byPair.get(pairKey(names[0], names[1]))?.length;
    const rotation = roundRobin(names);
    if (passes && rotation.every(round => round.every(([home, away]) => byPair.get(pairKey(home, away))?.length === passes))
        && matches.length === passes * names.length * (names.length - 1) / 2) {
      // For a legacy round robin, start with the round containing its first listed match.
      const first = matches[0];
      const firstRound = rotation.findIndex(round => round.some(([home, away]) => pairKey(home, away) === pairKey(first.home, first.away)));
      const ordered = [...rotation.slice(firstRound), ...rotation.slice(0, firstRound)];
      const sequence = new Map(matches.map((match, index) => [match, index]));
      return Array.from({ length: passes }, (_, pass) => ordered.map(pairings => {
        const games = pairings.map(([home, away]) => byPair.get(pairKey(home, away))[pass]).sort((a, b) => sequence.get(a) - sequence.get(b));
        return { matches: games, playing: new Set(games.flatMap(match => [match.home, match.away])) };
      })).flat();
    }
    // Preserve existing pairings in partial schedules and use the first round with both sides free.
    const rounds = [];
    for (const match of matches) {
      let round = rounds.find(entry => !entry.playing.has(match.home) && !entry.playing.has(match.away));
      if (!round) {
        round = { matches: [], playing: new Set() };
        rounds.push(round);
      }
      round.matches.push(match);
      round.playing.add(match.home).add(match.away);
    }
    return rounds;
  }

  function fixtureRounds(matches, entrants = []) {
    if (!matches.length) return [];
    const names = [...new Set([...entrants, ...matches.flatMap(match => [match.home, match.away])].filter(Boolean))];
    return (recordedRounds(matches) || legacyRounds(matches, names)).map((round, index) => ({
      number: round.number ?? index + 1,
      matches: round.matches,
      byes: names.filter(name => !round.playing.has(name)),
      scored: round.matches.filter(scoreEntered).length
    }));
  }

  function attachRounds(matches, entrants) {
    return fixtureRounds(matches, entrants).flatMap(({ number, matches: games }) => games.map(match => ({ ...match, round: number })));
  }

  function leagueFixtures(names, gamesPerEntrant, makeFixture) {
    const count = names.length;
    if (count < 2 || !Number.isInteger(gamesPerEntrant) || gamesPerEntrant < 1 || gamesPerEntrant >= count || (count * gamesPerEntrant) % 2) return [];
    const indices = names.map((_, index) => index);
    if (count % 2 === 0) {
      return roundRobin(indices).slice(0, gamesPerEntrant).flatMap((round, index) =>
        round.map(([home, away]) => ({ ...makeFixture(home, away), round: index + 1 }))
      );
    }
    // With odd-sized fields each cyclic offset gives everyone two distinct opponents.
    const matches = [];
    for (let offset = 1; offset <= gamesPerEntrant / 2; offset += 1) {
      for (const home of indices) matches.push(makeFixture(home, (home + offset) % count));
    }
    return attachRounds(matches, names);
  }

  function scoreRoundLayout(runtime, matches, entrants, updateScore, rowClass) {
    const { jsx, jsxs } = runtime;
    const rounds = fixtureRounds(matches, entrants);
    const next = rounds.find(round => round.scored < round.matches.length)?.number ?? rounds[0]?.number;
    return jsx("div", { className: "fixture-rounds", children: rounds.map(round =>
      jsxs("details", { className: "fixture-round", open: round.number === next, children: [
        jsxs("summary", { children: [jsx("strong", { children: "Round " + round.number }), jsx("span", { children: round.scored + " of " + round.matches.length + " scored" })] }),
        jsx("div", { className: rowClass, children: round.matches.map(match =>
          jsxs("div", { children: [
            jsx("span", { children: match.home }),
            jsx("input", { "aria-label": match.home + " score against " + match.away, type: "text", inputMode: "numeric", pattern: "[0-9]*", maxLength: 2, value: match.homeScore, onChange: event => updateScore(match.id, "home", event.target.value) }),
            jsx("em", { "aria-hidden": true, children: "–" }),
            jsx("input", { "aria-label": match.away + " score against " + match.home, type: "text", inputMode: "numeric", pattern: "[0-9]*", maxLength: 2, value: match.awayScore, onChange: event => updateScore(match.id, "away", event.target.value) }),
            jsx("span", { children: match.away })
          ] }, match.id)
        ) }),
        round.byes.length ? jsx("p", { className: "fixture-round-byes", children: "Bye: " + round.byes.join(", ") }) : null
      ] }, round.number)
    ) });
  }

  globalThis.UFLTournaments = { fixtureRounds, attachRounds, leagueFixtures, scoreRoundLayout };
})();
