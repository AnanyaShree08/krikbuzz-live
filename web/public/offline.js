try {
  const card = JSON.parse(localStorage.getItem("demo-scorecard"));
  if (card) {
    document.getElementById("score").textContent = card.runs + "/" + card.wickets;
    document.getElementById("innings").textContent =
      "Innings " +
      card.innings +
      " · " +
      card.overs +
      " overs · Run rate " +
      card.runRate +
      (card.target ? " · Target " + card.target : "");
    document.getElementById("line").textContent = card.commentary;
    document.getElementById("time").textContent = "Last saved " + new Date(card.savedAt).toLocaleString();
  }
} catch {}
window.addEventListener("online", () => location.replace("/"));
