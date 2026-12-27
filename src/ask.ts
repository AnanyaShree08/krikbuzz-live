import type { Ball } from "./cricket.js";
import { scoreboard } from "./cricket.js";
import { llm } from "./llm.js";
import { situation, total, insights } from "./stats.js";

export const REFUSAL = "I can't answer that from this match's data.";

export function keywordIntent(q: string) {
  const stat = /\bsixes?\b|\bsix\b/i.test(q)
    ? "sixes"
    : /\bfours?\b/i.test(q)
      ? "fours"
      : /boundar/i.test(q)
        ? "boundaries"
        : /wicket|bowler/i.test(q)
          ? "wickets"
          : /extras?/i.test(q)
            ? "extras"
            : /balls? faced/i.test(q)
              ? "balls"
              : "runs";
  const leader = /most|highest|top|best/i.test(q);
  return { stat, leader, question: q };
}
export function answer(intent: ReturnType<typeof keywordIntent>, balls: Ball[], question = intent.question) {
  const q = question
    .toLowerCase()
    .replace(/[?.,!]/g, "")
    .trim();
  if (
    !balls.length ||
    /\b(will|predict|career|yesterday|tomorrow|season|last match|weather|speed|probability|why|where|distance|fastest|average)\b/.test(
      q,
    )
  )
    return REFUSAL;
  const state = situation(balls);
  if (/^(who won( the match)?|match result|what was the result)$/.test(q))
    return state.result || "The match is still in progress.";
  const current = balls.filter((b) => b.innings === state.innings);
  if (
    /^(what happened in the last 12 deliveries|who has the momentum|which over changed the match|which bowler was most economical|what were the key turning points|which batter contributed the most)$/.test(
      q,
    )
  )
    return insights(current).join(" ");
  if (
    /^(what is the |what's the )?(target|runs required|how many runs are needed|required run rate|runs needed|runs needed next over)$/.test(
      q,
    )
  ) {
    if (state.need === null) return "The first innings is in progress. The target is still open.";
    return (
      state.result ||
      "Target " +
        state.target +
        ". " +
        state.need +
        " needed from " +
        state.left +
        " legal balls. Required rate " +
        state.required +
        ". At that pace, aim for " +
        Math.ceil((state.need * Math.min(6, state.left)) / state.left) +
        " in the next " +
        Math.min(6, state.left) +
        " legal balls."
    );
  }
  const inn = q.match(/\b(?:innings (\d+)|(first|second|1st|2nd) innings)\b/);
  const innings = inn ? Number(inn[1] ?? (/^first|^1/.test(inn[2]) ? 1 : 2)) : null;
  const over = q.match(/\b(?:over (\d+)|(\d+)(?:st|nd|rd|th) over|last over)\b/);
  const tail = q.match(/\blast (\d+) (?:balls?|deliveries)\b/);
  let sample = innings ? balls.filter((b) => b.innings === innings) : over ? current : balls;
  if (inn && !innings) return REFUSAL;
  if (over) {
    const number =
      over[0] === "last over"
        ? sample.filter((b) => !b.extra && b.ball === 6).at(-1)?.over
        : Number(over[1] ?? over[2]);
    sample = sample.filter((b) => b.over === number);
  }
  if (tail) {
    const n = Number(tail[1]);
    if (n < 1 || n > sample.length) return REFUSAL;
    sample = sample.slice(-n);
  }
  if (!sample.length) return REFUSAL;
  let rest = q;
  for (const part of [inn, over, tail]) if (part) rest = rest.replace(part[0], " ");
  const names = [...new Set(balls.flatMap((b) => [b.batter, b.bowler]))];
  const name = names.find((n) => new RegExp("\\b" + n.toLowerCase() + "\\b").test(rest));
  if (name) rest = rest.replace(name.toLowerCase(), " ");
  if (/\b(fours?|six|sixes) and (fours?|six|sixes)\b/.test(q)) return REFUSAL;
  const unknown = rest
    .replace(
      /\b(how|many|much|was|is|are|were|what|who|the|a|in|of|from|on|by|for|this|match|total|so|far|did|has|have|hit|scored?|made|taken?|took|get|got|runs?|sixes|six|fours?|boundaries|boundary|wickets?|extras?|balls?|faced|top|highest|most|best|scorer|bowler|rate|current|and|during|please|show|me|tell|team|batting|s)\b|'/g,
      "",
    )
    .trim();
  if (
    (/\bwho\b/.test(q) && !intent.leader) ||
    unknown ||
    (!name && /\bdid\b/.test(rest)) ||
    !/\b(runs?|score|scorer|four|fours|six|sixes|boundary|boundaries|wickets?|extras?|bowler|faced)\b/.test(
      rest,
    )
  )
    return REFUSAL;
  const { stat, leader } = intent;
  if (!name && !leader && !over && !tail && /\b(score|run rate)\b/.test(q) && stat === "runs") {
    const s = scoreboard(innings ? sample : balls);
    return (
      "Innings " +
      s.innings +
      ": " +
      s.runs +
      "/" +
      s.wickets +
      " after " +
      s.overs +
      " overs, run rate " +
      s.runRate +
      "."
    );
  }
  const bowling = stat === "wickets" || stat === "extras";
  const player = (b: Ball) => (bowling ? b.bowler : b.batter);
  function count(list: Ball[]) {
    if (stat === "runs") return list.reduce((n, b) => n + b.runs, 0);
    if (stat === "extras") return list.reduce((n, b) => n + b.extraRuns, 0);
    return list.filter((b) =>
      stat === "balls"
        ? b.extra !== "wide"
        : stat === "wickets"
          ? b.wicket
          : stat === "boundaries"
            ? b.runs === 4 || b.runs === 6
            : b.runs === (stat === "fours" ? 4 : 6),
    ).length;
  }
  if (leader && name) return REFUSAL;
  if (leader) {
    const totals = [...new Set(sample.map(player))].map((n) => ({
      n,
      value: count(sample.filter((b) => player(b) === n)),
    }));
    const max = Math.max(...totals.map((t) => t.value));
    return (
      totals
        .filter((t) => t.value === max)
        .map((t) => t.n)
        .join(", ") +
      ": " +
      max +
      " " +
      stat +
      "."
    );
  }
  if (name) {
    const mine = sample.filter((b) => player(b) === name);
    if (!mine.length) return REFUSAL;
    return (
      name +
      (["fours", "sixes", "boundaries"].includes(stat) ? " hit " : ": ") +
      count(mine) +
      " " +
      stat +
      "."
    );
  }
  return (stat === "runs" ? total(sample) : count(sample)) + " " + stat + " in total.";
}
export async function ask(question: string, balls: Ball[]) {
  const direct = answer(keywordIntent(question), balls, question);
  if (!balls.length || !/^explain (the )?(momentum|turning points|match insights)\??$/i.test(question.trim()))
    return direct;
  const facts = insights(balls.filter((b) => b.innings === balls.at(-1)!.innings));
  const choice = await llm(
    "Choose the most relevant factual highlight for the question. Return its zero-based array index only.",
    JSON.stringify({ question, facts }),
  );
  const index = choice && /^\d$/.test(choice) ? Number(choice) : -1;
  return facts[index] ?? facts.join(" ");
}
