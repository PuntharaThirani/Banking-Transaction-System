const DASHBOARD_API = "../backend/dashboard/dashboard_data.php";
const LOGOUT_API = "../backend/admin/admin_logout.php";
const LOGIN_PAGE = "admin-login.html";


// HELPERS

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
        window.location.href = LOGIN_PAGE;
        return null;
    }

    return result;
}

// RENDER

function renderStats(stats) {
    setText("totalBalance", formatMoney(stats.total_balance));
    setText("totalAccounts", Number(stats.total_accounts).toLocaleString());
    setText("todayTransactions", Number(stats.today_transactions).toLocaleString());

    setText(
        "successRate",
        stats.success_rate === null ? "--" : stats.success_rate + "%"
    );

    setText("failedTransactions", Number(stats.failed_transactions).toLocaleString());
}

function renderRecentTransactions(transactions) {
    const body = document.getElementById("recentTransactions");

    if (!body) {
        return;
    }

    if (!Array.isArray(transactions) || transactions.length === 0) {
        body.innerHTML = `
            <tr>
                <td colspan="5" class="empty-row">
                    <i class="bi bi-inbox fs-4 d-block mb-2"></i>
                    No transaction records available yet.
                </td>
            </tr>`;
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

function showError(message) {
    const body = document.getElementById("recentTransactions");

    if (body) {
        body.innerHTML = `
            <tr>
                <td colspan="5" class="empty-row text-danger">
                    <i class="bi bi-exclamation-triangle fs-4 d-block mb-2"></i>
                    ${escapeHtml(message)}
                </td>
            </tr>`;
    }
}


// LOAD DASHBOARD

async function loadDashboard() {
    try {
        const result = await requestJson(DASHBOARD_API);

        if (result === null) {
            return; // redirected to login
        }

        if (!result.success) {
            showError(result.message || "Unable to load dashboard data.");
            return;
        }

        renderStats(result.stats);
        renderRecentTransactions(result.recent_transactions);

    } catch (error) {
        console.error(error);
        showError("Cannot connect to the server.");
    }
}


// LOGOUT

async function logout() {
    try {
        await fetch(LOGOUT_API, {
            method: "POST",
            credentials: "same-origin"
        });
    } catch (error) {
        console.error(error);
    }

    window.location.href = LOGIN_PAGE;
}

const logoutButton = document.getElementById("logoutBtn");

if (logoutButton) {
    logoutButton.addEventListener("click", logout);
}

// START

loadDashboard();