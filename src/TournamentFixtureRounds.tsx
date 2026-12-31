import * as jsxRuntime from "react/jsx-runtime";
import { scoreRoundLayout } from "./core/tournamentRounds";
import "./fixture-rounds.css";

type Props = {
  matches: Parameters<typeof scoreRoundLayout>[1];
  entrants: string[];
  updateScore: Parameters<typeof scoreRoundLayout>[3];
  rowClass: "league-fixtures" | "group-fixtures";
};

export default function TournamentFixtureRounds({ matches, entrants, updateScore, rowClass }: Props) {
  return scoreRoundLayout(jsxRuntime, matches, entrants, updateScore, rowClass);
}
