import { leader } from "./cup";
import type { GameState } from "./engine";
import { ShareResult } from "./ShareResult";

export function FinishScreen({ game, mode, onReplay }: { game: Pick<GameState, "teams" | "winner" | "guessGame">; mode: string; onReplay: () => void }) {
  const teams = (["red", "blue"] as const).map((id) => game.teams[id]);
  const unit = game.guessGame ? "جولة" : "نقطة", score = (n: number) => `${n.toLocaleString("ar-SA")} ${unit}`;
  // By the scores too, for matches that were stopped before the game itself named the team ahead.
  const ahead = leader(game);
  const title = ahead ? `الفائز: ${game.teams[ahead].name}` : "انتهت المباراة بالتعادل";
  return <section className="finish-celebration" aria-label="نتيجة المباراة">
    <img className="finish-logo" src="./redesign/brand/bulbul-head.png" alt="بلبل" />
    <h1 className="winner-banner">{title}</h1>
    <div className="finish-scores">{teams.map((team) => <div className="finish-score" key={team.id}><b>{team.name}</b><strong>{score(team.score)}</strong></div>)}</div>
    <div className="finish-actions"><button className="primary" onClick={onReplay}>العب مرة أخرى</button><ShareResult card={{
      kicker: mode, title,
      rows: teams.map((team) => ({ name: team.name, value: score(team.score) })),
      text: `${title}. ${teams.map((team) => `${team.name}: ${score(team.score)}`).join("، ")}. تعالوا العبوا معنا بلبل:`,
    }} /><a href="#">العودة للقائمة الرئيسية</a></div>
  </section>;
}
