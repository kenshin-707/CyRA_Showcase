/**
 * CyRA CTF 2026 — Showcase Scoreboard & Analytics Engine
 * Manages summary figures, podium cards, ECharts timeline,
 * live search/filtering, challenge matrix, and team telemetry drawer.
 */

(function () {
  "use strict";

  let scoreboardData = [];
  let top10Data = {};
  let challengesData = [];
  let outroData = {};
  let teamSolvesMap = {};
  let chartInstance = null;
  let resizeBound = false;

  function isLightTheme() {
    return document.documentElement.getAttribute("data-bs-theme") === "light";
  }

  const BLOOD_ICON_SVG = `
    <svg class="blood-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `.trim();

  const CHEVRON_RIGHT_SVG = `
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M9 18l6-6-6-6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `.trim();

  async function loadData() {
    if (window.__CYRA_DATA__) {
      scoreboardData = window.__CYRA_DATA__.scoreboard || [];
      top10Data = window.__CYRA_DATA__.scoreboardTop10 || {};
      challengesData = window.__CYRA_DATA__.challenges || [];
      outroData = window.__CYRA_DATA__.outro || {};
      teamSolvesMap = window.__CYRA_DATA__.teamsDetail || {};
      initApp();
      return;
    }

    try {
      const [sbRes, topRes, chRes, outroRes, tmRes] = await Promise.all([
        fetch("./data/scoreboard.json"),
        fetch("./data/scoreboard_top10.json"),
        fetch("./data/challenges.json"),
        fetch("./data/outro-data.json"),
        fetch("./data/teams_detail.json")
      ]);

      scoreboardData = (await sbRes.json()).data || [];
      top10Data = (await topRes.json()).data || {};
      challengesData = (await chRes.json()).data || [];
      outroData = (await outroRes.json()).data || {};
      teamSolvesMap = (await tmRes.json()).data || {};
    } catch (e) {
      console.error("Error loading static data:", e);
    }

    initApp();
  }

  function initApp() {
    renderStats();
    renderPodium();
    renderScoreboardTable(scoreboardData);
    initChart();
    renderChallengesOverview();
    bindEvents();
  }

  /* ------------------------------------------------------------------
   * Summary Figures
   * ------------------------------------------------------------------ */
  function renderStats() {
    const totalTeams = scoreboardData.length || 0;
    let totalContestants = 0;
    let totalSolves = 0;

    scoreboardData.forEach(t => {
      totalContestants += (t.members ? t.members.length : 1);
      totalSolves += (t.total_solves || 0);
    });

    const totalChallenges = challengesData.length || 0;
    const solvedChallenges = challengesData.filter(c => c.solves_count > 0).length;

    const elTeams = document.getElementById("stat-total-teams");
    const elContestants = document.getElementById("stat-total-contestants");
    const elSolves = document.getElementById("stat-total-solves");
    const elChallenges = document.getElementById("stat-total-challenges");
    const elTopScore = document.getElementById("stat-top-score");
    const elTopTeam = document.getElementById("stat-top-team");
    const elBloodCount = document.getElementById("stat-blood-count");
    const elChampion = document.getElementById("stat-blood-champion");

    if (elTeams) elTeams.textContent = totalTeams.toLocaleString();
    if (elContestants) elContestants.textContent = `${totalContestants.toLocaleString()} contestants`;
    if (elSolves) elSolves.textContent = totalSolves.toLocaleString();
    if (elChallenges) elChallenges.textContent = `${solvedChallenges} of ${totalChallenges} challenges solved`;

    if (scoreboardData.length > 0) {
      const top = scoreboardData[0];
      if (elTopScore) elTopScore.textContent = (top.score || 0).toLocaleString();
      if (elTopTeam) elTopTeam.textContent = `${top.name} · ${top.total_solves || 0} solves`;
    }

    if (outroData.top_blood_champion) {
      const champ = outroData.top_blood_champion;
      if (elBloodCount) elBloodCount.textContent = (champ.blood_count || 0).toLocaleString();
      if (elChampion) {
        const pts = champ.total_blood_points ? ` · ${champ.total_blood_points.toLocaleString()} pts` : "";
        elChampion.textContent = `${champ.player_name}${pts}`;
      }
    }
  }

  /* ------------------------------------------------------------------
   * Champions Podium (Top 3)
   * ------------------------------------------------------------------ */
  function renderPodium() {
    const podiumEl = document.getElementById("podium-cards");
    if (!podiumEl || scoreboardData.length < 3) return;

    const first = scoreboardData[0];
    const second = scoreboardData[1];
    const third = scoreboardData[2];

    const makeMembers = (team) => {
      if (!team.members || !team.members.length) return "";
      return team.members
        .map(m => `
          <div class="podium-member-row">
            <span class="podium-member-name">${escapeHtml(m.name)}</span>
            <span class="podium-member-pts">${Number(m.score || 0).toLocaleString()} pts</span>
          </div>
        `)
        .join("");
    };

    const renderCard = (team, rankLabel, cardClass, orderClass) => `
      <article class="podium-card ${cardClass} ${orderClass}" data-team-id="${team.account_id}" tabindex="0" role="button" aria-label="Inspect ${escapeHtml(team.name)}">
        <div>
          <div class="podium-top-row">
            <span class="podium-rank-label">${rankLabel}</span>
            <span class="podium-solves-meta">${team.total_solves || 0} solves · ${team.members?.length || 0} members</span>
          </div>
          <h3 class="podium-team-name">${escapeHtml(team.name)}</h3>
          <div class="podium-score">${Number(team.score || 0).toLocaleString()}<span class="podium-score-unit">pts</span></div>
        </div>
        <div class="podium-members">
          ${makeMembers(team)}
        </div>
      </article>
    `;

    podiumEl.innerHTML = [
      renderCard(second, "#02 · Second place", "silver-podium", "order-2nd"),
      renderCard(first, "#01 · First place", "gold-podium", "order-1st"),
      renderCard(third, "#03 · Third place", "bronze-podium", "order-3rd")
    ].join("");

    podiumEl.querySelectorAll(".podium-card").forEach(card => {
      const open = () => openTeamDrawer(parseInt(card.dataset.teamId, 10));
      card.addEventListener("click", open);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });
    });
  }

  /* ------------------------------------------------------------------
   * Scoreboard Table
   * ------------------------------------------------------------------ */
  function renderScoreboardTable(teams) {
    const tbody = document.getElementById("scoreboard-tbody");
    const countEl = document.getElementById("scoreboard-count");
    if (!tbody) return;

    if (countEl) {
      countEl.textContent = `${teams.length} ${teams.length === 1 ? "team" : "teams"}`;
    }

    if (!teams.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="5" class="empty-table-cell">
            No teams match the current search or filter.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = teams.map((team, idx) => {
      const rank = team.pos || (idx + 1);
      const rankFormatted = `#${rank < 10 ? "0" + rank : rank}`;
      let rowClass = "cyra-table-row";
      if (rank === 1) rowClass += " row-rank-1";
      else if (rank === 2) rowClass += " row-rank-2";
      else if (rank === 3) rowClass += " row-rank-3";

      const fbCount = team.first_bloods_count || 0;
      const fbBadge = fbCount > 0
        ? `<span class="first-blood-marker" title="${fbCount} first blood${fbCount > 1 ? "s" : ""}">${BLOOD_ICON_SVG}<span>${fbCount}</span></span>`
        : "";

      const memberNames = team.members ? team.members.map(m => escapeHtml(m.name)).join(", ") : "";

      return `
        <tr class="${rowClass}" data-team-id="${team.account_id}" tabindex="0">
          <td><span class="rank-num">${rankFormatted}</span></td>
          <td>
            <div class="team-cell-main">
              <span class="team-cell-name">${escapeHtml(team.name)}</span>
              ${fbBadge}
            </div>
            <div class="team-cell-members">${memberNames}</div>
          </td>
          <td class="cell-solves">${team.total_solves || 0}</td>
          <td class="cell-score">${Number(team.score || 0).toLocaleString()}<span class="cell-score-unit">pts</span></td>
          <td class="cell-action">${CHEVRON_RIGHT_SVG}</td>
        </tr>
      `;
    }).join("");

    tbody.querySelectorAll("tr[data-team-id]").forEach(row => {
      const open = () => openTeamDrawer(parseInt(row.dataset.teamId, 10));
      row.addEventListener("click", open);
      row.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });
    });
  }

  /* ------------------------------------------------------------------
   * Interactive ECharts Timeline Graph (One leading accent + neutral steps)
   * ------------------------------------------------------------------ */
  function initChart() {
    const container = document.getElementById("scoregraph");
    if (!container || !window.echarts || !top10Data) return;

    if (chartInstance) {
      chartInstance.dispose();
    }

    chartInstance = window.echarts.init(container);
    const light = isLightTheme();

    const leaderColor = light ? "#c92a4c" : "#e14b6a";
    const winnerName = scoreboardData[0]?.name;
    const rankColorByTeam = {};
    scoreboardData.slice(0, 10).forEach((t, index) => {
      if (index === 0) {
        rankColorByTeam[t.name] = leaderColor;
      } else if (index === 1) {
        rankColorByTeam[t.name] = light ? "#4b5565" : "#a3a9b8";
      } else if (index === 2) {
        rankColorByTeam[t.name] = light ? "#6b7487" : "#8790a3";
      } else {
        const opacity = Math.max(0.28, 0.62 - (index - 2) * 0.05);
        rankColorByTeam[t.name] = light
          ? `rgba(75, 85, 101, ${opacity.toFixed(2)})`
          : `rgba(122, 130, 150, ${opacity.toFixed(2)})`;
      }
    });

    const teams = Object.keys(top10Data);
    const series = [];
    const legendData = [];

    teams.forEach(tKey => {
      const teamObj = top10Data[tKey];
      if (!teamObj || !teamObj.solves) return;

      const isLeader = teamObj.name === winnerName;
      const color = rankColorByTeam[teamObj.name] || (light ? "rgba(75, 85, 101, 0.35)" : "rgba(122, 130, 150, 0.35)");
      legendData.push(teamObj.name);

      let cumScore = 0;
      const points = [];

      teamObj.solves.forEach(solve => {
        cumScore += solve.value;
        const solveDate = window.dayjs ? window.dayjs(solve.date).toDate() : new Date(solve.date);
        points.push([solveDate, cumScore]);
      });

      series.push({
        name: teamObj.name,
        type: "line",
        smooth: 0.25,
        showSymbol: false,
        symbolSize: 5,
        z: isLeader ? 10 : 2,
        data: points,
        itemStyle: { color },
        lineStyle: {
          width: isLeader ? 2.5 : 1.5,
          color
        },
        emphasis: {
          focus: "series",
          lineStyle: {
            width: 2.5,
            color: isLeader ? leaderColor : (light ? "#111827" : "#eef0f5")
          }
        }
      });
    });

    const option = {
      backgroundColor: "transparent",
      tooltip: {
        trigger: "axis",
        backgroundColor: light ? "#ffffff" : "#07080d",
        borderColor: light ? "rgba(17, 24, 39, 0.16)" : "rgba(238, 240, 245, 0.14)",
        borderWidth: 1,
        padding: [10, 12],
        textStyle: {
          color: light ? "#111827" : "#eef0f5",
          fontFamily: "'IBM Plex Mono', monospace",
          fontSize: 12
        },
        axisPointer: {
          type: "line",
          lineStyle: {
            color: light ? "rgba(17, 24, 39, 0.22)" : "rgba(238, 240, 245, 0.22)",
            width: 1
          }
        }
      },
      legend: {
        data: legendData,
        type: "scroll",
        bottom: 0,
        icon: "roundRect",
        itemWidth: 12,
        itemHeight: 3,
        itemGap: 16,
        textStyle: {
          color: light ? "#4b5565" : "#a3a9b8",
          fontFamily: "'IBM Plex Mono', monospace",
          fontSize: 12
        },
        pageIconColor: light ? "#4b5565" : "#a3a9b8",
        pageIconInactiveColor: light ? "#cbd5e1" : "#464d5e",
        pageTextStyle: { color: light ? "#6b7487" : "#7a8296" }
      },
      grid: {
        left: 12,
        right: 16,
        top: 40,
        bottom: 44,
        containLabel: true
      },
      xAxis: {
        type: "time",
        boundaryGap: false,
        axisLabel: {
          color: light ? "#6b7487" : "#7a8296",
          fontFamily: "'IBM Plex Mono', monospace",
          fontSize: 11
        },
        axisLine: { lineStyle: { color: light ? "rgba(17, 24, 39, 0.1)" : "rgba(238, 240, 245, 0.08)" } },
        axisTick: { show: false },
        splitLine: { show: false }
      },
      yAxis: {
        type: "value",
        axisLabel: {
          color: light ? "#6b7487" : "#7a8296",
          fontFamily: "'IBM Plex Mono', monospace",
          fontSize: 11
        },
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: light ? "rgba(17, 24, 39, 0.08)" : "rgba(238, 240, 245, 0.06)", type: "solid" } }
      },
      dataZoom: [
        {
          type: "slider",
          height: 16,
          top: 6,
          backgroundColor: light ? "#eef1f6" : "#07080d",
          fillerColor: light ? "rgba(17, 24, 39, 0.08)" : "rgba(238, 240, 245, 0.08)",
          borderColor: light ? "rgba(17, 24, 39, 0.1)" : "rgba(238, 240, 245, 0.08)",
          dataBackground: {
            lineStyle: { color: light ? "rgba(17, 24, 39, 0.18)" : "rgba(238, 240, 245, 0.16)" },
            areaStyle: { color: light ? "rgba(17, 24, 39, 0.04)" : "rgba(238, 240, 245, 0.04)" }
          },
          selectedDataBackground: {
            lineStyle: { color: leaderColor },
            areaStyle: { color: light ? "rgba(201, 42, 76, 0.12)" : "rgba(225, 75, 106, 0.12)" }
          },
          handleStyle: {
            color: light ? "#4b5565" : "#a3a9b8",
            borderColor: light ? "#111827" : "#eef0f5"
          },
          textStyle: {
            color: light ? "#6b7487" : "#7a8296",
            fontFamily: "'IBM Plex Mono', monospace",
            fontSize: 11
          }
        }
      ],
      series: series
    };

    chartInstance.setOption(option);
    if (!resizeBound) {
      resizeBound = true;
      window.addEventListener("resize", () => {
        if (chartInstance) chartInstance.resize();
      });
    }
  }

  /* ------------------------------------------------------------------
   * Team Solves Drilldown Drawer
   * ------------------------------------------------------------------ */
  function openTeamDrawer(teamId) {
    const team = scoreboardData.find(t => t.account_id === teamId);
    if (!team) return;

    const drawer = document.getElementById("team-drawer");
    const backdrop = document.getElementById("team-drawer-backdrop");
    const titleEl = document.getElementById("drawer-team-name");
    const bodyEl = document.getElementById("drawer-body-content");

    if (!drawer || !backdrop || !titleEl || !bodyEl) return;

    titleEl.textContent = team.name;

    const memberChips = (team.members || []).map(m => `
      <div class="drawer-member-card">
        <span class="drawer-member-name">${escapeHtml(m.name)}</span>
        <span class="drawer-member-pts">${Number(m.score || 0).toLocaleString()} pts</span>
      </div>
    `).join("");

    const solves = teamSolvesMap[teamId] || team.solves || [];
    const solvesHtml = solves.length ? solves.map(s => {
      const fbBadge = s.is_first_blood
        ? `<span class="first-blood-marker" title="First blood">${BLOOD_ICON_SVG}<span>First blood</span></span>`
        : "";
      const cat = s.category || "General";

      return `
        <div class="solve-item ${s.is_first_blood ? "is-fb" : ""}">
          <div style="min-width: 0; flex: 1;">
            <div class="solve-item-title-row">
              <span class="category-tag">${escapeHtml(cat)}</span>
              <span class="solve-item-name">${escapeHtml(s.challenge_name)}</span>
              ${fbBadge}
            </div>
            <div class="solve-meta">
              ${escapeHtml(s.user_name || "Team")} &middot; ${formatDate(s.date)}
            </div>
          </div>
          <div class="solve-pts">+${Number(s.value || 0).toLocaleString()} pts</div>
        </div>
      `;
    }).join("") : `<div class="empty-table-cell">No solves recorded for this team.</div>`;

    bodyEl.innerHTML = `
      <div class="drawer-stats-row">
        <div class="drawer-mini-stat">
          <div class="val">#${team.pos || "--"}</div>
          <div class="lbl">Final rank</div>
        </div>
        <div class="drawer-mini-stat">
          <div class="val">${Number(team.score || 0).toLocaleString()}</div>
          <div class="lbl">Points</div>
        </div>
        <div class="drawer-mini-stat">
          <div class="val">${solves.length}</div>
          <div class="lbl">Flags captured</div>
        </div>
      </div>

      <div class="drawer-section-header">
        <span class="drawer-section-title">Team roster</span>
        <span class="drawer-section-count">${team.members?.length || 0} members</span>
      </div>
      <div class="drawer-roster-grid">
        ${memberChips}
      </div>

      <div class="drawer-section-header">
        <span class="drawer-section-title">Solved challenges</span>
        <span class="drawer-section-count">${solves.length} solves</span>
      </div>
      <div class="solves-stream">
        ${solvesHtml}
      </div>
    `;

    drawer.classList.add("active");
    drawer.setAttribute("aria-hidden", "false");
    backdrop.classList.add("active");
    document.body.style.overflow = "hidden";
  }

  function closeTeamDrawer() {
    const drawer = document.getElementById("team-drawer");
    const backdrop = document.getElementById("team-drawer-backdrop");
    if (drawer) {
      drawer.classList.remove("active");
      drawer.setAttribute("aria-hidden", "true");
    }
    if (backdrop) backdrop.classList.remove("active");
    document.body.style.overflow = "";
  }

  /* ------------------------------------------------------------------
   * Challenges Matrix
   * ------------------------------------------------------------------ */
  function renderChallengesOverview() {
    const container = document.getElementById("categories-container");
    if (!container || !challengesData.length) return;

    const cats = {};
    challengesData.forEach(c => {
      const cat = c.category || "General";
      if (!cats[cat]) cats[cat] = [];
      cats[cat].push(c);
    });

    const catHtml = Object.keys(cats).sort().map(catName => {
      const chals = cats[catName];
      const solvedCount = chals.filter(c => c.solves_count > 0).length;
      const totalPoints = chals.reduce((sum, c) => sum + c.value, 0);

      const items = chals.map(ch => {
        const isUntouched = ch.solves_count === 0;
        const fbSolver = ch.first_blood ? escapeHtml(ch.first_blood.team_name) : "Unclaimed";
        return `
          <div class="challenge-row ${isUntouched ? "is-unsolved" : ""}">
            <div class="challenge-info">
              <div class="challenge-name">${escapeHtml(ch.name)}</div>
              <div class="challenge-blood ${isUntouched ? "challenge-blood--unsolved" : "challenge-blood--claimed"}">
                ${isUntouched
                  ? `<span>Unsolved</span>`
                  : `${BLOOD_ICON_SVG}<span>${fbSolver}</span>`}
              </div>
            </div>
            <div class="challenge-metrics">
              <div class="challenge-pts">${Number(ch.value || 0).toLocaleString()} pts</div>
              <div class="challenge-solves">${ch.solves_count} ${ch.solves_count === 1 ? "solve" : "solves"}</div>
            </div>
          </div>
        `;
      }).join("");

      return `
        <article class="category-card">
          <div class="category-card-header">
            <h3 class="category-card-title">${escapeHtml(catName)}</h3>
            <span class="category-card-ratio">${solvedCount}/${chals.length} solved</span>
          </div>
          <div class="category-card-list">
            ${items}
          </div>
          <div class="category-card-footer">
            <span>${chals.length} challenges</span>
            <span>${totalPoints.toLocaleString()} pts total</span>
          </div>
        </article>
      `;
    }).join("");

    container.innerHTML = catHtml;
  }

  /* ------------------------------------------------------------------
   * Event Listeners & Search
   * ------------------------------------------------------------------ */
  function bindEvents() {
    const searchInput = document.getElementById("search-team");
    const filterTabs = document.querySelectorAll(".filter-tab");

    let currentFilter = "all";

    function applyFilter() {
      const q = (searchInput?.value || "").toLowerCase().trim();
      const filtered = scoreboardData.filter(team => {
        const nameMatch = team.name.toLowerCase().includes(q);
        const memberMatch = team.members?.some(m => m.name.toLowerCase().includes(q));
        if (q && !nameMatch && !memberMatch) return false;

        if (currentFilter === "top10") {
          return team.pos <= 10;
        } else if (currentFilter === "bloods") {
          return (team.first_bloods_count || 0) > 0;
        } else if (currentFilter === "highsolves") {
          return (team.total_solves || 0) >= 10;
        }
        return true;
      });

      renderScoreboardTable(filtered);
    }

    if (searchInput) {
      searchInput.addEventListener("input", applyFilter);
    }

    filterTabs.forEach(tab => {
      tab.addEventListener("click", () => {
        filterTabs.forEach(t => t.classList.remove("active"));
        tab.classList.add("active");
        currentFilter = tab.dataset.filter || "all";
        applyFilter();
      });
    });

    document.getElementById("drawer-close-btn")?.addEventListener("click", closeTeamDrawer);
    document.getElementById("team-drawer-backdrop")?.addEventListener("click", closeTeamDrawer);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeTeamDrawer();
    });

    const themeBtn = document.getElementById("theme-toggle-btn");
    const syncThemeButton = () => {
      if (!themeBtn) return;
      const light = isLightTheme();
      themeBtn.setAttribute("aria-label", light ? "Switch to dark mode" : "Switch to light mode");
      themeBtn.setAttribute("title", light ? "Switch to dark mode" : "Switch to light mode");
    };
    syncThemeButton();

    if (themeBtn) {
      themeBtn.addEventListener("click", () => {
        const nextTheme = isLightTheme() ? "dark" : "light";
        document.documentElement.setAttribute("data-bs-theme", nextTheme);
        try {
          localStorage.setItem("cyra-showcase-theme", nextTheme);
        } catch (e) {}
        syncThemeButton();
        initChart();
      });
    }
  }

  function escapeHtml(str) {
    if (!str) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function formatDate(isoStr) {
    if (!isoStr) return "";
    try {
      const d = new Date(isoStr);
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    } catch {
      return isoStr;
    }
  }

  document.addEventListener("DOMContentLoaded", loadData);
})();
