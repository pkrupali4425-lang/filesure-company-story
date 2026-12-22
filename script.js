
let financialChart = null;

// Format financial values in INR lakhs.
function formatMoney(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }

  return "₹" + value.toLocaleString("en-IN", {
    maximumFractionDigits: 2
  }) + " L";
}

// Protect displayed text from HTML injection.
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

// Parse both ISO and DD/MM/YYYY dates.
function parseDate(value) {
  if (!value) return null;

  let date;

  if (/^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
    const [day, month, year] = value.split("/");
    date = new Date(`${year}-${month}-${day}T00:00:00Z`);
  } else {
    date = new Date(value);
  }

  return Number.isNaN(date.getTime()) ? null : date;
}

function displayDate(value) {
  const date = parseDate(value);

  if (!date) return "Date unavailable";

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  });
}

// Convert all financial values into INR lakhs.
function toLakhs(value, unit) {
  const amount = Number(value);

  if (value === null || value === undefined || value === "" ||
      !Number.isFinite(amount)) {
    return null;
  }

  switch (String(unit || "").toLowerCase()) {
    case "rupees":
      return amount / 100000;
    case "lakhs":
      return amount;
    case "crores":
      return amount * 100;
    default:
      return null;
  }
}

// Financial years included in the chart and missing-year check.
function getFinancialYears() {
  const years = [];

  for (let start = 2016; start <= 2024; start++) {
    years.push(`${start}-${String(start + 1).slice(-2)}`);
  }

  return years;
}

// Normalize filing dates so different date formats can be compared.
function getCanonicalFilingKey(filing) {
  const normalized = { ...filing };
  const date = parseDate(filing.filed);

  if (date) {
    normalized.filed = date.toISOString().slice(0, 10);
  }

  return JSON.stringify(normalized);
}

// Detect data-quality problems.
function detectIssues(rawFilings, accounts) {
  const issues = [];

  // 1. Duplicate filing IDs.
  const idGroups = {};

  rawFilings.forEach(filing => {
    if (!filing.id) return;

    if (!idGroups[filing.id]) {
      idGroups[filing.id] = [];
    }

    idGroups[filing.id].push(filing);
  });

  Object.entries(idGroups).forEach(([id, records]) => {
    if (records.length > 1) {
      issues.push({
        title: `Duplicate filing ID: ${id}`,
        description:
          `This filing appears ${records.length} times. ` +
          `The records have matching filing details and are counted only once.`
      });
    }
  });

  // 2. Revised accounts.
  rawFilings
    .filter(f =>
      f.form === "Accounts" &&
      String(f.note || "").toLowerCase().includes("revised")
    )
    .forEach(f => {
      issues.push({
        title: `Revised accounts for FY ${f.financial_year}`,
        description:
          `Filing ${f.id} is marked revised. The revised figures are used instead of the earlier accounts figures for this year.`
      });
    });

  // 3. Missing financial years.
  const reportedYears = accounts.map(a => a.financial_year);

  const missingYears = getFinancialYears().filter(
    year => !reportedYears.includes(year)
  );

  missingYears.forEach(year => {
    issues.push({
      title: `Missing accounts for FY ${year}`,
      description:
        "No accounts filing was found for this financial year. " +
        "The missing figures are not estimated or filled in."
    });
  });

  // 4. Loan chronology check.
  const loan = rawFilings.find(f => f.form === "Loan registered");
  const repayment = rawFilings.find(f => f.form === "Loan repaid");

  if (loan && repayment) {
    const loanDate = parseDate(loan.filed);
    const repaymentDate = parseDate(repayment.filed);

    if (loanDate && repaymentDate && repaymentDate < loanDate) {
      issues.push({
        title: "Loan repayment appears before registration",
        description:
          `The repayment filing (${displayDate(repayment.filed)}) ` +
          `is earlier than the loan registration (${displayDate(loan.filed)}). ` +
          "This chronology needs verification."
      });
    }
  }

  // 5. Flag only exceptional revenue movements between
  // consecutive financial years. Do not compare across missing years.
  const sortedAccounts = [...accounts].sort(
    (a, b) => a.financial_year.localeCompare(b.financial_year)
  );

  for (let i = 1; i < sortedAccounts.length; i++) {
    const previous = sortedAccounts[i - 1];
    const current = sortedAccounts[i];

    const previousStart = Number(previous.financial_year.slice(0, 4));
    const currentStart = Number(current.financial_year.slice(0, 4));

    if (currentStart !== previousStart + 1) continue;

    if (
      previous.revenue !== null &&
      current.revenue !== null &&
      previous.revenue > 0
    ) {
      const change =
        ((current.revenue - previous.revenue) / previous.revenue) * 100;

      if (change <= -80) {
        issues.push({
          title: `Sharp revenue decline in FY ${current.financial_year}`,
          description:
            `Revenue decreased by ${Math.abs(change).toFixed(1)}% ` +
            "compared with the previous financial year. " +
            "This significant fall should be verified."
        });
      } else if (change >= 500) {
        issues.push({
          title: `Exceptional revenue increase in FY ${current.financial_year}`,
          description:
            `Revenue increased by ${change.toFixed(1)}% ` +
            "compared with the previous financial year. " +
            "This unusually large increase should be verified."
        });
      }
    }
  }

  return issues;
}

// Display the filing events in date order.
function buildTimeline(filings) {
  const timeline = document.getElementById("timeline");

  const sorted = [...filings].sort((a, b) => {
    const dateA = parseDate(a.filed)?.getTime() ?? 0;
    const dateB = parseDate(b.filed)?.getTime() ?? 0;
    return dateA - dateB;
  });

  if (sorted.length === 0) {
    timeline.innerHTML =
      "<p class='muted'>No filing events available.</p>";
    return;
  }

  timeline.innerHTML = sorted.map(f => {
    let description = "";

    switch (f.form) {
      case "Incorporation":
        description =
          `The company was incorporated with initial capital of ` +
          `${formatMoney(Number(f.capital_inr) / 100000)}. ` +
          `Directors: ${(f.directors || []).map(escapeHTML).join(", ")}.`;
        break;

      case "Accounts":
        description =
          `Financial year ${escapeHTML(f.financial_year)}: ` +
          `revenue ${formatMoney(toLakhs(f.revenue, f.unit))}, ` +
          `profit ${formatMoney(toLakhs(f.profit, f.unit))}.`;

        if (f.note) {
          description += ` ${escapeHTML(f.note)} accounts.`;
        }
        break;

      case "Annual return":
        description =
          `${f.shareholders ?? "Unknown"} shareholders reported ` +
          `for FY ${escapeHTML(f.financial_year)}.`;
        break;

      case "Share allotment":
        description =
          `${Number(f.shares || 0).toLocaleString("en-IN")} shares allotted, ` +
          `raising ${formatMoney(Number(f.raised_inr || 0) / 100000)}.`;
        break;

      case "Loan registered":
      case "Loan repaid":
        description =
          `${escapeHTML(f.lender || "Lender not specified")}: ` +
          `${formatMoney(Number(f.amount_inr || 0) / 100000)}.`;
        break;

      case "Director joined":
        description = `${escapeHTML(f.name)} joined the board.`;
        break;

      case "Director left":
        description = `${escapeHTML(f.name)} left the board.`;
        break;

      default:
        description = "A company filing was recorded.";
    }

    return `
      <article class="timeline-item">
        <div class="timeline-date">${displayDate(f.filed)}</div>
        <div class="timeline-marker"></div>
        <div class="timeline-content">
          <h3>${escapeHTML(f.form)}</h3>
          <p>${description}</p>
          <span class="event-tag">${escapeHTML(f.id)}</span>
        </div>
      </article>
    `;
  }).join("");
}

// Display detected data-quality issues.
function buildIssues(issues) {
  const container = document.getElementById("issuesList");

  if (issues.length === 0) {
    container.innerHTML = `
      <div class="issue-item">
        <div class="issue-icon">✓</div>
        <div>
          <h3>No data-quality issues detected</h3>
          <p>Basic checks did not identify any issues in the supplied records.</p>
        </div>
      </div>
    `;
    return;
  }

  container.innerHTML = issues.map(issue => `
    <article class="issue-item">
      <div class="issue-icon">!</div>
      <div>
        <h3>${escapeHTML(issue.title)}</h3>
        <p>${escapeHTML(issue.description)}</p>
      </div>
    </article>
  `).join("");
}

// Draw revenue and profit with separate scales.
function buildChart(accounts) {
  const canvas = document.getElementById("financialChart");

  if (typeof Chart === "undefined") {
    canvas.parentElement.innerHTML =
      "<p class='muted'>Chart library could not load. Check your internet connection.</p>";
    return;
  }

  const allYears = getFinancialYears();

  const revenueData = allYears.map(year => {
    const account = accounts.find(a => a.financial_year === year);
    return account ? account.revenue : null;
  });

  const profitData = allYears.map(year => {
    const account = accounts.find(a => a.financial_year === year);
    return account ? account.profit : null;
  });

  if (financialChart) {
    financialChart.destroy();
  }

  financialChart = new Chart(canvas, {
    type: "line",

    data: {
      labels: allYears,

      datasets: [
        {
          label: "Revenue",
          data: revenueData,
          yAxisID: "y",
          borderColor: "#167d72",
          backgroundColor: "#167d72",
          borderWidth: 3,
          pointRadius: 4,
          tension: 0.3,
          spanGaps: false
        },
        {
          label: "Profit",
          data: profitData,
          yAxisID: "y1",
          borderColor: "#bd7736",
          backgroundColor: "#bd7736",
          borderWidth: 3,
          pointRadius: 4,
          tension: 0.3,
          spanGaps: false
        }
      ]
    },

    options: {
      responsive: true,
      maintainAspectRatio: false,

      interaction: {
        intersect: false,
        mode: "index"
      },

      plugins: {
        legend: {
          position: "bottom",
          labels: {
            usePointStyle: true,
            padding: 20
          }
        },

        tooltip: {
          callbacks: {
            label: context =>
              `${context.dataset.label}: ${formatMoney(context.parsed.y)}`
          }
        }
      },

      scales: {
        y: {
          type: "linear",
          position: "left",
          beginAtZero: true,
          title: {
            display: true,
            text: "Revenue (INR lakhs)"
          },
          ticks: {
            callback: value => `₹${value}L`
          },
          grid: {
            color: "#edf0ed"
          }
        },

        y1: {
          type: "linear",
          position: "right",
          beginAtZero: false,
          title: {
            display: true,
            text: "Profit (INR lakhs)"
          },
          ticks: {
            callback: value => `₹${value}L`
          },
          grid: {
            drawOnChartArea: false
          }
        },

        x: {
          grid: {
            display: false
          }
        }
      }
    }
  });
}

// Show helpful messages if the data cannot load.
function showError(message) {
  document.getElementById("companyName").textContent =
    "Unable to load company";

  document.getElementById("dataStatus").textContent = message;

  document.getElementById("timeline").innerHTML =
    `<p class="muted">${escapeHTML(message)}</p>`;

  document.getElementById("issuesList").innerHTML =
    `<p class="muted">${escapeHTML(message)}</p>`;
}

// Load and process the company JSON.
async function loadCompanyData() {
  try {
    const response = await fetch("data/filings.json");

    if (!response.ok) {
      throw new Error(
        "Could not find data/filings.json. Check the file location."
      );
    }

    const data = await response.json();

    if (
      !data ||
      typeof data.company !== "string" ||
      !Array.isArray(data.filings) ||
      data.filings.length === 0
    ) {
      throw new Error("The JSON file has an invalid or empty structure.");
    }

    const rawFilings = data.filings;

    // Remove exact duplicates and records that only differ
    // in their date format.
    const seen = new Set();

    const filings = rawFilings.filter(f => {
      const key = getCanonicalFilingKey(f);

      if (seen.has(key)) return false;

      seen.add(key);
      return true;
    });

    // Group accounts by financial year.
    const accountGroups = {};

    filings
      .filter(f => f.form === "Accounts")
      .forEach(f => {
        if (!f.financial_year) return;

        if (!accountGroups[f.financial_year]) {
          accountGroups[f.financial_year] = [];
        }

        accountGroups[f.financial_year].push(f);
      });

    // Prefer revised accounts where available.
    const accounts = Object.entries(accountGroups)
      .map(([year, records]) => {
        const selected =
          records.find(f =>
            String(f.note || "").toLowerCase().includes("revised")
          ) || records[0];

        return {
          financial_year: year,
          revenue: toLakhs(selected.revenue, selected.unit),
          profit: toLakhs(selected.profit, selected.unit),
          filing_id: selected.id
        };
      })
      .sort((a, b) =>
        a.financial_year.localeCompare(b.financial_year)
      );

    if (accounts.length === 0) {
      throw new Error("No valid accounts filings were found in this JSON.");
    }

    // Company profile.
    document.getElementById("companyName").textContent = data.company;

    const dates = filings
      .map(f => parseDate(f.filed))
      .filter(Boolean)
      .sort((a, b) => a - b);

    document.getElementById("firstFiling").textContent =
      dates.length
        ? dates[0].toLocaleDateString("en-IN", {
            month: "short",
            year: "numeric",
            timeZone: "UTC"
          })
        : "Not available";

    document.getElementById("filingCount").textContent =
      `${filings.length} records`;

    document.getElementById("dataPeriod").textContent =
      dates.length
        ? `${dates[0].getUTCFullYear()}–${dates[dates.length - 1].getUTCFullYear()}`
        : "Not available";

    // Latest financial figures.
    const latest = accounts[accounts.length - 1];

    document.getElementById("latestRevenue").textContent =
      formatMoney(latest.revenue);

    document.getElementById("latestProfit").textContent =
      formatMoney(latest.profit);

    document.getElementById("revenueYear").textContent =
      `Financial year ${latest.financial_year}`;

    document.getElementById("profitYear").textContent =
      `Financial year ${latest.financial_year}`;

    document.getElementById("yearCount").textContent =
      accounts.length;

    // Run checks using the original filings so duplicate IDs
    // are still detected even after duplicate copies are removed.
    const issues = detectIssues(rawFilings, accounts);

    document.getElementById("issueCount").textContent =
      issues.length;

    // Display the dashboard.
    buildChart(accounts);
    buildTimeline(filings);
    buildIssues(issues);

    document.getElementById("dataStatus").textContent =
      `Successfully loaded ${filings.length} unique filing records. ` +
      "Financial values are normalized to INR lakhs.";

  } catch (error) {
    console.error("FileSure loading error:", error);

    showError(
      error.message || "Something went wrong while loading the data."
    );
  }
}

// Start the application.
loadCompanyData();
