// ---------- State ----------
let DECISIONS = [];
let LAST_UPDATED = null;
let SOURCE_URL = "";

// ---------- Helpers ----------
function formatDate(input) {
  if (!input) return "—";
  const d = new Date(input);
  if (isNaN(d)) return input; // fall back to raw string if it's not a parseable date
  return d.toLocaleDateString("en-IE", { day: "2-digit", month: "short", year: "numeric" });
}

function statusClass(status) {
  return {
    Approved: "is-approved",
    Refused: "is-refused",
    Pending: "is-pending",
  }[status] || "is-pending";
}

// ---------- Load real data ----------
async function loadDecisions() {
  try {
    const res = await fetch("data/decisions.json", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();

    DECISIONS = json.decisions || [];
    LAST_UPDATED = json.lastUpdated;
    SOURCE_URL = json.sourceUrl || "";
  } catch (err) {
    console.error("Could not load decisions data:", err);
    DECISIONS = [];
  }

  renderStats();
  renderTable(DECISIONS);
}

// ---------- Stats ----------
function renderStats() {
  const total = DECISIONS.length;
  const approved = DECISIONS.filter(d => d.status === "Approved").length;
  const rate = total ? Math.round((approved / total) * 100) : 0;

  document.getElementById("stat-total").textContent = total.toLocaleString("en-IE");
  document.getElementById("stat-approved").textContent = total ? `${rate}%` : "—";
  document.getElementById("stat-updated").textContent = LAST_UPDATED
    ? new Date(LAST_UPDATED).toLocaleString("en-IE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })
    : "Not yet fetched";
}

// ---------- Table ----------
function renderTable(rows) {
  const body = document.getElementById("decisions-body");
  body.innerHTML = "";

  if (!rows.length) {
    body.innerHTML = `<tr><td colspan="5" class="empty-row">
      No data yet. Run the update workflow (see README) to pull the real NDVO list.
    </td></tr>`;
    return;
  }

  const sorted = [...rows].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 50);

  sorted.forEach(d => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="mono">${d.ref}</td>
      <td>${d.office}</td>
      <td>${d.category || "—"}</td>
      <td><span class="pill ${statusClass(d.status)}">${d.status}</span></td>
      <td>${formatDate(d.date)}</td>
    `;
    body.appendChild(tr);
  });
}

// ---------- Lookup / Stamp ----------
function showResult(entry, refTyped) {
  const zone = document.getElementById("result-zone");
  const stamp = document.getElementById("stamp");
  const details = document.getElementById("result-details");

  zone.hidden = false;

  if (!entry) {
    stamp.textContent = "NOT FOUND";
    stamp.className = "stamp is-notfound";
    details.innerHTML = `
      <p class="result-ref">${refTyped}</p>
      <p class="result-line">This reference hasn't appeared in the published decision list yet. The New Delhi office publishes an update by approx. 11:00 AM IST each day.</p>
    `;
    return;
  }

  stamp.textContent = entry.status.toUpperCase();
  stamp.className = `stamp ${statusClass(entry.status)}`;
  details.innerHTML = `
    <p class="result-ref">${entry.ref}</p>
    <p class="result-line"><strong>${entry.office}</strong> visa office &middot; ${entry.category || "Unspecified"} category</p>
    <p class="result-line">Decision date: ${formatDate(entry.date)}</p>
  `;
}

function handleLookup(e) {
  e.preventDefault();
  const refValue = document.getElementById("ref-input").value.trim().toUpperCase();
  const office = document.getElementById("office-select").value;

  const match = DECISIONS.find(d =>
    d.ref.toUpperCase() === refValue && (office === "all" || d.office === office)
  );

  showResult(match, refValue);
  document.getElementById("result-zone").scrollIntoView({ behavior: "smooth", block: "start" });
}

// ---------- Suggestion form ----------
function handleSuggest(e) {
  e.preventDefault();
  const name = document.getElementById("s-name").value.trim();
  const note = document.getElementById("suggest-note");

  note.textContent = `Thanks${name ? ", " + name : ""} — your suggestion has been noted.`;
  e.target.reset();
}

// ---------- Init ----------
document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("year").textContent = new Date().getFullYear();

  loadDecisions();

  document.getElementById("lookup-form").addEventListener("submit", handleLookup);
  document.getElementById("suggest-form").addEventListener("submit", handleSuggest);

  document.querySelectorAll(".hint-link").forEach(btn => {
    btn.addEventListener("click", () => {
      document.getElementById("ref-input").value = btn.dataset.fill;
      document.getElementById("ref-input").focus();
    });
  });
});
