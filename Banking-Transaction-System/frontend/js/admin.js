const ADMIN_DASHBOARD_API = "../backend/admin/admin_dashboard.php";
const ADMIN_LOGOUT_API = "../backend/admin/admin_logout.php";
const ADMIN_LOGIN_PAGE = "admin-login.html";



function formatMoney(value) {
    const number = Number(value);

    if (Number.isNaN(number)) {
        return "--";
    }

    return number.toLocaleString("en-LK", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function escapeHtml(value) {
    const div = document.createElement("div");
    div.textContent = value ?? "";
    return div.innerHTML;
}

function setText(id, value) {
    const element = document.getElementById(id);

    if (element) {
        element.textContent = value;
    }
}

function statusBadge(status) {
    const text = String(status || "").toUpperCase();

    let css = "bg-secondary";

    if (text === "SUCCESS") {
        css = "bg-success";
    } else if (text === "ROLLED_BACK") {
        css = "bg-warning text-dark";
    } else if (text === "FAILED") {
        css = "bg-danger";
    }

    return `<span class="badge ${css}">${escapeHtml(text.replace("_", " "))}</span>`;
}

function messageRow(text, extraClass = "") {
    return `
        <tr>
            <td colspan="5" class="empty-message ${extraClass}">
                ${escapeHtml(text)}
            </td>
        </tr>`;
}

async function requestJson(url, options = {}) {
    const response = await fetch(url, {
        credentials: "same-origin",
        ...options
    });

    let result = {};

    try {
        result = await response.json();
    } catch (error) {
        result = { success: false, message: "Invalid server response." };
    }

    // Not logged in or session expired
    if (response.status === 401) {
        window.location.replace(ADMIN_LOGIN_PAGE);
        return null;
    }

    return result;
}


// RENDER

function renderStats(stats) {
    setText("adminTotalAccounts", Number(stats.total_accounts).toLocaleString());
    setText("adminTotalBalance", "LKR " + formatMoney(stats.total_balance));
    setText("adminTotalTransactions", Number(stats.total_transactions).toLocaleString());
    setText("adminFailedTransactions", Number(stats.failed_transactions).toLocaleString());
}

function renderRecentTransactions(transactions) {
    const body = document.getElementById("adminRecentTransactions");

    if (!body) {
        return;
    }

    if (!Array.isArray(transactions) || transactions.length === 0) {
        body.innerHTML = messageRow("No transactions found.");
        return;
    }

    body.innerHTML = transactions.map(function (t) {
        return `
            <tr>
                <td>
                    <strong>${escapeHtml(t.transaction_id)}</strong><br>
                    <small class="text-secondary">${escapeHtml(t.transaction_type)}</small>
                </td>
                <td>${escapeHtml(t.account_number)}</td>
                <td>${escapeHtml(t.created_at)}</td>
                <td>LKR ${formatMoney(t.amount)}</td>
                <td>${statusBadge(t.status)}</td>
            </tr>`;
    }).join("");
}

function renderFailedTransactions(failed) {
    const body = document.getElementById("adminFailedTransactionList");

    if (!body) {
        return;
    }

    if (!Array.isArray(failed) || failed.length === 0) {
        body.innerHTML = messageRow("No failed transactions.");
        return;
    }

    body.innerHTML = failed.map(function (f) {
        const from = f.from_account ? escapeHtml(f.from_account) : "-";
        const to = f.to_account ? escapeHtml(f.to_account) : "-";

        return `
            <tr>
                <td>
                    <strong>${escapeHtml(f.transaction_id || "-")}</strong><br>
                    <small class="text-secondary">${escapeHtml(f.created_at)}</small>
                </td>
                <td><span class="badge bg-danger">${escapeHtml(f.error_code)}</span></td>
                <td>${from} &rarr; ${to}</td>
                <td>${f.amount === null ? "-" : "LKR " + formatMoney(f.amount)}</td>
                <td>${escapeHtml(f.reason)}</td>
            </tr>`;
    }).join("");
}

function showError(message) {
    const recent = document.getElementById("adminRecentTransactions");
    const failed = document.getElementById("adminFailedTransactionList");

    if (recent) {
        recent.innerHTML = messageRow(message, "text-danger");
    }

    if (failed) {
        failed.innerHTML = messageRow(message, "text-danger");
    }
}


// LOAD DASHBOARD

async function loadAdminDashboard() {
    const refreshButton = document.getElementById("refreshDashboard");

    if (refreshButton) {
        refreshButton.disabled = true;
    }

    try {
        const result = await requestJson(ADMIN_DASHBOARD_API);

        if (result === null) {
            return; // redirected to login
        }

        if (!result.success) {
            showError(result.message || "Unable to load dashboard data.");
            return;
        }

        renderStats(result.stats);
        renderRecentTransactions(result.recent_transactions);
        renderFailedTransactions(result.failed_transactions);

    } catch (error) {
        console.error("Admin Dashboard Error:", error);
        showError("Cannot connect to the server.");

    } finally {
        if (refreshButton) {
            refreshButton.disabled = false;
        }
    }
}


// LOGOUT

async function adminLogout(event) {
    event.preventDefault();

    try {
        await fetch(ADMIN_LOGOUT_API, {
            method: "POST",
            credentials: "same-origin"
        });
    } catch (error) {
        console.error("Logout Error:", error);
    }

    window.location.replace(ADMIN_LOGIN_PAGE);
}



// EVENTS + START

const logoutLink = document.getElementById("logoutButton");

if (logoutLink) {
    logoutLink.addEventListener("click", adminLogout);
}

const refreshBtn = document.getElementById("refreshDashboard");

if (refreshBtn) {
    refreshBtn.addEventListener("click", loadAdminDashboard);
}

loadAdminDashboard();