import type { GameState } from "./engine";

export function FinishScreen({ game, onReplay }: { game: Pick<GameState, "teams" | "winner" | "guessGame">; onReplay: () => void }) {
  const teams = (["red", "blue"] as const).map((id) => game.teams[id]);
  return <section className="finish-celebration" aria-label="نتيجة المباراة">
    <img className="finish-logo" src="./redesign/brand/bulbul-head.png" alt="بلبل" />
    <h1 className="winner-banner">{game.winner ? `الفائز: ${game.teams[game.winner].name}` : "انتهت المباراة بالتعادل"}</h1>
    <div className="finish-scores">{teams.map((team) => <div className="finish-score" key={team.id}><b>{team.name}</b><strong>{team.score.toLocaleString("ar-SA")} {game.guessGame ? "جولة" : "نقطة"}</strong></div>)}</div>
    <div className="finish-actions"><button className="primary" onClick={onReplay}>العب مرة أخرى</button><a href="#">العودة للقائمة الرئيسية</a></div>
  </section>;
}
