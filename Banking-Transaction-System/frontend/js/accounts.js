// ==================================
// CONFIG
// ==================================

const CREATE_ACCOUNT_API = "../backend/accounts/create_account.php";
const GENERATE_NUMBER_API = "../backend/accounts/generate_account_number.php";
const GET_ACCOUNTS_API = "../backend/accounts/get_accounts.php";
const GET_ACCOUNT_API = "../backend/accounts/get_account.php";
const CREATE_CUSTOMER_LOGIN_API = "../backend/accounts/create_customer_login.php";
const ACCOUNTS_LOGOUT_API = "../backend/admin/admin_logout.php";
const ACCOUNTS_LOGIN_PAGE = "admin-login.html";

let allAccounts = [];


// ==================================
// ELEMENTS
// ==================================

const accountForm = document.getElementById("accountForm");
const customerNameInput = document.getElementById("customerName");
const emailInput = document.getElementById("email");
const phoneInput = document.getElementById("phone");
const nicInput = document.getElementById("nic");
const addressInput = document.getElementById("address");
const accountNumberInput = document.getElementById("accountNumber");
const loginPasswordInput = document.getElementById("loginPassword");
const generateLoginPasswordButton = document.getElementById("generateLoginPassword");
const accountTypeInput = document.getElementById("accountType");
const initialDepositInput = document.getElementById("initialDeposit");
const openingDateInput = document.getElementById("openingDate");
const generateButton = document.getElementById("generateAccountNumber");
const searchInput = document.getElementById("searchAccounts");
const tableBody = document.getElementById("accountsTableBody");
const submitButton = accountForm.querySelector("button[type='submit']");


// ==================================
// HELPERS
// ==================================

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

// Today's date in local time (YYYY-MM-DD)
function getToday() {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");

    return `${now.getFullYear()}-${month}-${day}`;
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
        window.location.replace(ACCOUNTS_LOGIN_PAGE);
        return null;
    }

    result.httpStatus = response.status;

    return result;
}


// ==================================
// FORM MESSAGE
// ==================================

const formMessage = document.createElement("div");
formMessage.className = "alert d-none mt-3";
formMessage.setAttribute("role", "alert");
accountForm.parentNode.insertBefore(formMessage, accountForm);

function showFormMessage(type, text) {
    formMessage.className = `alert alert-${type} mt-3`;
    formMessage.textContent = text;
    formMessage.scrollIntoView({ behavior: "smooth", block: "center" });
}

function hideFormMessage() {
    formMessage.className = "alert d-none mt-3";
    formMessage.textContent = "";
}


// ==================================
// ACCOUNT NUMBER GENERATION
// ==================================

async function fetchAccountNumber() {
    try {
        const result = await requestJson(GENERATE_NUMBER_API);

        if (result && result.success) {
            return result.account_number;
        }

    } catch (error) {
        console.error("Generate Account Number Error:", error);
    }

    return null;
}

async function generateAccountNumber() {
    generateButton.disabled = true;

    const number = await fetchAccountNumber();

    if (number) {
        accountNumberInput.value = number;
    } else {
        showFormMessage("danger", "Unable to generate account number. Please try again.");
    }

    generateButton.disabled = false;
}


// ==================================
// CUSTOMER LOGIN PASSWORD GENERATION
// (client-side: no uniqueness check needed, unlike account numbers)
// ==================================

function generateLoginPassword() {
    // Avoid look-alike characters (I/l/1, O/0)
    const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    const lower = "abcdefghjkmnpqrstuvwxyz";
    const digits = "23456789";
    const symbols = "!@#%*";
    const all = upper + lower + digits + symbols;

    function randomChar(charset) {
        const bytes = new Uint32Array(1);
        crypto.getRandomValues(bytes);
        return charset[bytes[0] % charset.length];
    }

    let password =
        randomChar(upper) +
        randomChar(lower) +
        randomChar(digits) +
        randomChar(symbols);

    for (let i = 0; i < 6; i++) {
        password += randomChar(all);
    }

    // Shuffle so the fixed positions above aren't predictable
    password = password
        .split("")
        .sort(() => crypto.getRandomValues(new Uint32Array(1))[0] - 2147483648)
        .join("");

    loginPasswordInput.value = password;
}


// ==================================
// FORM VALIDATION (matches create_account.php)
// ==================================

function validateForm() {
    const name = customerNameInput.value.trim();
    const email = emailInput.value.trim();
    const phone = phoneInput.value.trim();
    const nic = nicInput.value.trim().toUpperCase();
    const deposit = initialDepositInput.value.trim();
    const openingDate = openingDateInput.value;

    if (name.length < 3 || name.length > 100) {
        return "Customer name must be 3-100 characters.";
    }

    if (!/^[\p{L}\s.'-]+$/u.test(name)) {
        return "Please enter a valid customer name.";
    }

    if (email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return "Please enter a valid email address.";
    }

    if (phone === "") {
        return "Please enter contact number.";
    }

    if (!/^[0-9+\-\s()]{7,20}$/.test(phone)) {
        return "Please enter a valid contact number.";
    }

    if (nic === "") {
        return "Please enter NIC number.";
    }

    if (!/^(?:[0-9]{9}[VX]|[0-9]{12})$/.test(nic)) {
        return "Please enter a valid NIC number (9 digits + V/X, or 12 digits).";
    }

    if (addressInput.value.trim() === "") {
        return "Please enter residential address.";
    }

    if (accountTypeInput.value !== "Savings" && accountTypeInput.value !== "Current") {
        return "Please select a valid account type.";
    }

    if (!/^\d+(\.\d{1,2})?$/.test(deposit)) {
        return "Please enter a valid initial deposit (maximum 2 decimal places).";
    }

    if (Number(deposit) <= 0) {
        return "Initial deposit must be greater than zero.";
    }

    if (openingDate === "") {
        return "Please select the opening date.";
    }

    if (openingDate > getToday()) {
        return "Opening date cannot be in the future.";
    }

    const loginPassword = loginPasswordInput.value.trim();

    if (loginPassword.length < 8) {
        return "Customer login password must be at least 8 characters.";
    }

    if (
        !/[A-Z]/.test(loginPassword) ||
        !/[a-z]/.test(loginPassword) ||
        !/[0-9]/.test(loginPassword)
    ) {
        return "Login password must include an uppercase letter, a lowercase letter and a digit.";
    }

    return null;
}


// ==================================
// CREATE ACCOUNT
// ==================================

function postAccount(payload) {
    return requestJson(CREATE_ACCOUNT_API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    });
}

async function handleSubmit(event) {
    event.preventDefault();
    hideFormMessage();

    const error = validateForm();

    if (error) {
        showFormMessage("danger", error);
        return;
    }

    if (accountNumberInput.value.trim() === "") {
        await generateAccountNumber();
    }

    const payload = {
        customer_name: customerNameInput.value.trim(),
        account_number: accountNumberInput.value.trim(),
        email: emailInput.value.trim(),
        phone: phoneInput.value.trim(),
        nic: nicInput.value.trim().toUpperCase(),
        address: addressInput.value.trim(),
        account_type: accountTypeInput.value,
        opening_date: openingDateInput.value,
        initial_deposit: initialDepositInput.value.trim(),
        login_email: emailInput.value.trim(),
        login_password: loginPasswordInput.value.trim()
    };

    submitButton.disabled = true;

    try {
        let result = await postAccount(payload);

        if (result === null) {
            return; // redirected to login
        }

        // Account number already used: get a new one and try once more
        if (
            !result.success &&
            result.httpStatus === 409 &&
            /account number/i.test(result.message || "")
        ) {
            const newNumber = await fetchAccountNumber();

            if (newNumber) {
                payload.account_number = newNumber;
                accountNumberInput.value = newNumber;
                result = await postAccount(payload);

                if (result === null) {
                    return;
                }
            }
        }

        if (!result.success) {
            showFormMessage("danger", result.message || "Unable to create account.");
            return;
        }

        showFormMessage(
            "success",
            `Account ${result.account.account_number} created for ${result.account.customer_name}. ` +
            `Give the customer their login email (${payload.login_email}) and the password you just set — ` +
            `it will not be shown again. They must change it on first login.`
        );

        resetForm();
        await loadAccounts();

    } catch (err) {
        console.error("Create Account Error:", err);
        showFormMessage("danger", "Cannot connect to the server. Please try again.");

    } finally {
        submitButton.disabled = false;
    }
}

function resetForm() {
    accountForm.reset();
    openingDateInput.value = getToday();
    accountNumberInput.value = "";
    generateAccountNumber();
    generateLoginPassword();
}


// ==================================
// ACCOUNTS TABLE
// ==================================

function renderSummary(result) {
    setText("totalAccounts", Number(result.total_accounts).toLocaleString());
    setText("activeAccounts", Number(result.active_accounts).toLocaleString());
    setText("totalBalance", formatMoney(result.total_balance));
}

function accountStatusBadge(status) {
    const text = String(status || "ACTIVE").toUpperCase();

    let css = "status-completed";

    if (text === "INACTIVE") {
        css = "status-rollback";
    } else if (text === "CLOSED") {
        css = "bg-secondary text-white";
    }

    const label = text.charAt(0) + text.slice(1).toLowerCase();

    return `<span class="status ${css}">${escapeHtml(label)}</span>`;
}

function renderAccounts(accounts) {
    if (!Array.isArray(accounts) || accounts.length === 0) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="7" class="empty-row">
                    <i class="bi bi-inbox fs-4 d-block mb-2"></i>
                    No customer accounts found.
                </td>
            </tr>`;
        return;
    }

    tableBody.innerHTML = accounts.map(function (a) {
        return `
            <tr>
                <td><strong>${escapeHtml(a.account_number)}</strong></td>
                <td>
                    ${escapeHtml(a.customer_name)}<br>
                    <small class="text-secondary">${escapeHtml(a.email || a.phone || "")}</small>
                </td>
                <td>${escapeHtml(a.account_type)}</td>
                <td>${escapeHtml(a.opening_date)}</td>
                <td>LKR ${formatMoney(a.balance)}</td>
                <td>${accountStatusBadge(a.status)}</td>
                <td>
                    <button
                        type="button"
                        class="action-btn view-account" title="View details"
                        data-account="${escapeHtml(a.account_number)}"
                    >
                        <i class="bi bi-eye"></i>
                    </button>
                </td>
            </tr>`;
    }).join("");
}

function filterAccounts() {
    const term = searchInput.value.trim().toLowerCase();

    if (term === "") {
        renderAccounts(allAccounts);
        return;
    }

    renderAccounts(allAccounts.filter(function (a) {
        return (
            String(a.customer_name).toLowerCase().includes(term) ||
            String(a.account_number).includes(term)
        );
    }));
}

async function loadAccounts() {
    try {
        const result = await requestJson(GET_ACCOUNTS_API);

        if (result === null) {
            return;
        }

        if (!result.success) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="7" class="empty-row text-danger">
                        ${escapeHtml(result.message || "Unable to load accounts.")}
                    </td>
                </tr>`;
            return;
        }

        allAccounts = result.accounts;
        renderSummary(result);
        filterAccounts();

    } catch (error) {
        console.error("Load Accounts Error:", error);

        tableBody.innerHTML = `
            <tr>
                <td colspan="7" class="empty-row text-danger">
                    Cannot connect to the server.
                </td>
            </tr>`;
    }
}


// ==================================
// ACCOUNT DETAILS MODAL
// ==================================

const modalElement = document.createElement("div");
modalElement.className = "modal fade";
modalElement.id = "accountModal";
modalElement.tabIndex = -1;
modalElement.innerHTML = `
    <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
            <div class="modal-header">
                <h5 class="modal-title">Account Details</h5>
                <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body" id="accountModalBody"></div>
        </div>
    </div>`;
document.body.appendChild(modalElement);

function detailRow(label, value) {
    return `
        <div class="d-flex justify-content-between border-bottom py-2">
            <span class="text-secondary">${label}</span>
            <strong class="text-end">${escapeHtml(value || "-")}</strong>
        </div>`;
}

async function showAccountDetails(accountNumber) {
    const body = document.getElementById("accountModalBody");
    body.innerHTML = "Loading...";

    const modal = bootstrap.Modal.getOrCreateInstance(modalElement);
    modal.show();

    try {
        const result = await requestJson(
            `${GET_ACCOUNT_API}?account_number=${encodeURIComponent(accountNumber)}`
        );

        if (result === null) {
            return;
        }

        if (!result.success) {
            body.innerHTML = `<span class="text-danger">${escapeHtml(result.message)}</span>`;
            return;
        }

        const a = result.account;

        body.innerHTML =
            detailRow("Account Number", a.account_number) +
            detailRow("Customer Name", a.customer_name) +
            detailRow("Account Type", a.account_type) +
            detailRow("NIC", a.nic) +
            detailRow("Email", a.email) +
            detailRow("Phone", a.phone) +
            detailRow("Address", a.address) +
            detailRow("Opening Date", a.opening_date) +
            detailRow("Status", a.status) +
            detailRow("Current Balance", "LKR " + formatMoney(a.balance)) +
            `
            <div class="d-flex justify-content-between align-items-center border-top mt-2 pt-3">
                <span class="text-secondary" style="font-size:11px;">
                    Lost or forgotten customer login password?
                </span>
                <button
                    type="button"
                    class="btn-secondary-custom create-login-btn"
                    data-account="${escapeHtml(a.account_number)}"
                    data-email="${escapeHtml(a.email)}"
                >
                    <i class="bi bi-key me-1"></i>
                    Reset Login Password
                </button>
            </div>
            <div id="createLoginResult"></div>`;

    } catch (error) {
        console.error("Account Details Error:", error);
        body.innerHTML = `<span class="text-danger">Cannot connect to the server.</span>`;
    }
}

// Button lives inside dynamically-rendered modal content, so delegate
document.getElementById("accountModalBody").addEventListener("click", function (event) {
    const button = event.target.closest(".create-login-btn");

    if (button) {
        createCustomerLogin(button.dataset.account, button.dataset.email, button);
    }
});

async function createCustomerLogin(accountNumber, defaultEmail, button) {
    const resultBox = document.getElementById("createLoginResult");

    const email = window.prompt(
        "Login email for this customer (leave as-is to use the account's email on file):",
        defaultEmail || ""
    );

    // User pressed Cancel
    if (email === null) {
        return;
    }

    button.disabled = true;

    try {
        const result = await requestJson(CREATE_CUSTOMER_LOGIN_API, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                account_number: accountNumber,
                login_email: email.trim()
            })
        });

        if (result === null) {
            return; // redirected to login
        }

        if (!result.success) {
            resultBox.innerHTML = `
                <div class="alert alert-danger mt-3 mb-0" style="font-size:11px;">
                    ${escapeHtml(result.message || "Unable to create customer login.")}
                </div>`;
            return;
        }

        resultBox.innerHTML = `
            <div class="alert alert-success mt-3 mb-0" style="font-size:11px;">
                <strong>Give these to the customer now — the password will not be shown again.</strong><br><br>
                Login email: <strong>${escapeHtml(result.login_email)}</strong><br>
                Temporary password: <strong style="letter-spacing:1px;">${escapeHtml(result.temporary_password)}</strong><br>
                <span class="text-secondary">The customer must change this password on first login.</span>
            </div>`;

    } catch (error) {
        console.error("Create Customer Login Error:", error);
        resultBox.innerHTML = `
            <div class="alert alert-danger mt-3 mb-0" style="font-size:11px;">
                Cannot connect to the server.
            </div>`;

    } finally {
        button.disabled = false;
    }
}

tableBody.addEventListener("click", function (event) {
    const button = event.target.closest(".view-account");

    if (button) {
        showAccountDetails(button.dataset.account);
    }
});


// ==================================
// LOGOUT
// ==================================

async function logout() {
    try {
        await fetch(ACCOUNTS_LOGOUT_API, {
            method: "POST",
            credentials: "same-origin"
        });
    } catch (error) {
        console.error("Logout Error:", error);
    }

    window.location.replace(ACCOUNTS_LOGIN_PAGE);
}


// ==================================
// EVENTS + START
// ==================================

accountForm.addEventListener("submit", handleSubmit);
generateButton.addEventListener("click", generateAccountNumber);
generateLoginPasswordButton.addEventListener("click", generateLoginPassword);
searchInput.addEventListener("input", filterAccounts);

// Reset button: the browser clears all fields, so refill date, number and password
accountForm.addEventListener("reset", function () {
    hideFormMessage();

    setTimeout(function () {
        openingDateInput.value = getToday();
        accountNumberInput.value = "";
        generateAccountNumber();
        generateLoginPassword();
    }, 0);
});

const logoutLink = document.getElementById("logoutLink");

if (logoutLink) {
    logoutLink.addEventListener("click", function (event) {
        event.preventDefault();
        logout();
    });
}

openingDateInput.max = getToday();
openingDateInput.value = getToday();

generateAccountNumber();
generateLoginPassword();
loadAccounts();