"use strict";

/* API CONFIGURATION */

const CREATE_ACCOUNT_API = "../backend/accounts/create_account.php";
const GENERATE_NUMBER_API = "../backend/accounts/generate_account_number.php";
const GET_ACCOUNTS_API = "../backend/accounts/get_accounts.php";
const ACCOUNTS_LOGOUT_API = "../backend/admin/admin_logout.php";

const ACCOUNTS_LOGIN_PAGE = "admin-login.html";


/*  DOM ELEMENTS */

const accountForm = document.getElementById("accountForm");

const customerNameInput = document.getElementById("customerName");
const emailInput = document.getElementById("email");
const phoneInput = document.getElementById("phone");
const nicInput = document.getElementById("nic");
const addressInput = document.getElementById("address");

const accountNumberInput = document.getElementById("accountNumber");
const accountTypeInput = document.getElementById("accountType");
const initialDepositInput = document.getElementById("initialDeposit");
const openingDateInput = document.getElementById("openingDate");

const generateButton = document.getElementById("generateAccountNumber");

const accountsTableBody = document.getElementById("accountsTableBody");

const totalAccountsElement = document.getElementById("totalAccounts");
const activeAccountsElement = document.getElementById("activeAccounts");
const totalBalanceElement = document.getElementById("totalBalance");

const searchAccountsInput = document.getElementById("searchAccounts");
const topSearchInput = document.getElementById("topSearch");

const logoutLink = document.getElementById("logoutLink");

const successCard = document.getElementById("accountSuccessCard");


/*FORM MESSAGE */

let formMessage = document.getElementById("formMessage");

if (!formMessage && accountForm) {

    formMessage = document.createElement("div");
    formMessage.id = "formMessage";
    formMessage.style.display = "none";

    accountForm.parentNode.insertBefore(
        formMessage,
        accountForm
    );
}

function showFormMessage(type, message) {

    if (!formMessage) return;

    formMessage.className = `alert alert-${type} mt-3`;
    formMessage.textContent = message;
    formMessage.style.display = "block";

    formMessage.scrollIntoView({
        behavior: "smooth",
        block: "center"
    });
}

function hideFormMessage() {

    if (!formMessage) return;

    formMessage.style.display = "none";
    formMessage.textContent = "";
}


/* HELPER FUNCTIONS */

function escapeHtml(value) {

    return String(value ?? "").replace(/[&<>"']/g, function (char) {

        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return entities[char];
    });
}


function formatMoney(value) {

    const amount = Number(value || 0);

    return amount.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}


/* DATE FUNCTIONS */

function isValidDate(dateString) {

    if (!dateString) {
        console.log("Opening date is empty.");
        return false;
    }

    // Required format: YYYY-MM-DD
    const datePattern = /^\d{4}-\d{2}-\d{2}$/;

    if (!datePattern.test(dateString)) {
        console.log("Invalid date format:", dateString);
        return false;
    }

    const parts = dateString.split("-");

    const year = Number(parts[0]);
    const month = Number(parts[1]);
    const day = Number(parts[2]);

    const date = new Date(year, month - 1, day);

    const valid =
        date.getFullYear() === year &&
        date.getMonth() === month - 1 &&
        date.getDate() === day;

    console.log("Opening date:", dateString);
    console.log("Date valid:", valid);

    return valid;
}


function getTodayDate() {

    const today = new Date();

    const year = today.getFullYear();

    const month = String(
        today.getMonth() + 1
    ).padStart(2, "0");

    const day = String(
        today.getDate()
    ).padStart(2, "0");

    return `${year}-${month}-${day}`;
}


function setOpeningDate() {

    if (!openingDateInput) return;

    if (!openingDateInput.value) {
        openingDateInput.value = getTodayDate();
    }

    // Prevent future dates in the date picker
    openingDateInput.max = getTodayDate();

    console.log(
        "Current opening date:",
        openingDateInput.value
    );
}


/* API REQUEST HELPER */

async function requestJson(url, options = {}) {

    const response = await fetch(url, {

        credentials: "same-origin",
        cache: "no-store",

        ...options,

        headers: {
            ...(options.headers || {})
        }
    });

    let result;

    try {

        result = await response.json();

    } catch (error) {

        throw new Error("Invalid server response.");
    }

    if (response.status === 401) {

        window.location.href = ACCOUNTS_LOGIN_PAGE;

        return null;
    }

    return {
        ...result,
        httpStatus: response.status
    };
}


/* ACCOUNT NUMBER GENERATION */

async function fetchAccountNumber() {

    try {

        const result = await requestJson(
            GENERATE_NUMBER_API,
            {
                method: "GET"
            }
        );

        if (!result) return null;

        if (!result.success) {

            showFormMessage(
                "danger",
                result.message || "Unable to generate account number."
            );

            return null;
        }

        const accountNumber =
            result.account_number ||
            result.accountNumber ||
            result.account?.account_number;

        if (!accountNumber) {

            showFormMessage(
                "danger",
                "Account number was not returned by the server."
            );

            return null;
        }

        return String(accountNumber);

    } catch (error) {

        console.error("Account Number Error:", error);

        showFormMessage(
            "danger",
            "Unable to connect to the server to generate an account number."
        );

        return null;
    }
}


async function generateAccountNumber() {

    if (!generateButton || !accountNumberInput) return;

    generateButton.disabled = true;

    const originalContent = generateButton.innerHTML;

    generateButton.innerHTML =
        '<span class="spinner-border spinner-border-sm me-1"></span> Generating';

    try {

        const number = await fetchAccountNumber();

        if (number) {
            accountNumberInput.value = number;
        }

    } finally {

        generateButton.disabled = false;

        generateButton.innerHTML = originalContent;
    }
}


/* FORM VALIDATION */

function validateForm() {

    const customerName = customerNameInput.value.trim();

    const email = emailInput.value.trim();

    const phone = phoneInput.value.trim();

    const nic = nicInput.value.trim().toUpperCase();

    const address = addressInput.value.trim();

    const accountNumber = accountNumberInput.value.trim();

    const accountType = accountTypeInput.value;

    const depositValue = initialDepositInput.value.trim();

    const openingDate = openingDateInput.value;


    // CUSTOMER NAME

    if (
        customerName.length < 3 ||
        customerName.length > 100
    ) {
        return "Customer name must contain 3 to 100 characters.";
    }

    if (!/^[\p{L}\s.'-]+$/u.test(customerName)) {
        return "Customer name contains invalid characters.";
    }


    // EMAIL

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!email || !emailPattern.test(email)) {
        return "Please enter a valid email address.";
    }

    if (email.length > 150) {
        return "Email address is too long.";
    }


    // PHONE

    const phoneDigits = phone.replace(/\D/g, "");

    if (
        phoneDigits.length < 7 ||
        phoneDigits.length > 15
    ) {
        return "Please enter a valid contact number.";
    }


    // NIC


    const nicPattern = /^(?:\d{9}[VvXx]|\d{12})$/;

    if (!nicPattern.test(nic)) {
        return "Please enter a valid NIC number.";
    }


    // ADDRESS


    if (!address || address.length > 300) {
        return "Please enter a valid residential address.";
    }


    // ACCOUNT NUMBER

    if (!/^\d{4,16}$/.test(accountNumber)) {
        return "Please generate a valid account number.";
    }


    // ACCOUNT TYPE


    if (!["Savings", "Current"].includes(accountType)) {
        return "Please select a valid account type.";
    }


    // INITIAL DEPOSIT


    if (
        depositValue === "" ||
        !/^\d+(\.\d{1,2})?$/.test(depositValue)
    ) {
        return "Please enter a valid initial deposit amount.";
    }

    const deposit = Number(depositValue);

    if (!Number.isFinite(deposit) || deposit < 0) {
        return "Initial deposit cannot be negative.";
    }

    if (deposit > 9999999999.99) {
        return "Initial deposit amount is too large.";
    }


    // OPENING DATE
  
    if (!openingDate) {
        return "Please select an account opening date.";
    }

    if (!isValidDate(openingDate)) {
        return "Please select a valid account opening date.";
    }

    if (openingDate > getTodayDate()) {
        return "Opening date cannot be in the future.";
    }

    return null;
}


/* CREATE ACCOUNT API */

async function postAccount(payload) {

    return await requestJson(
        CREATE_ACCOUNT_API,
        {
            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify(payload)
        }
    );
}


/*  DISPLAY SUCCESS CARD*/

function displayAccountSuccess(account, customerLogin) {

    if (!successCard) {
        throw new Error("Account success card was not found in HTML.");
    }

    document.getElementById("successCustomerName").textContent =
        account.customer_name || "-";

    document.getElementById("successAccountNumber").textContent =
        account.account_number || "-";

    document.getElementById("successAccountType").textContent =
        account.account_type || "-";

    document.getElementById("successBalance").textContent =
        "LKR " + formatMoney(account.balance);

    document.getElementById("successLoginEmail").value =
        customerLogin.email || "";

    document.getElementById("successTemporaryPassword").value =
        customerLogin.temporary_password || "";


    successCard.style.display = "block";

    // COPY PASSWORD

    const copyPasswordButton =
        document.getElementById("copyPasswordButton");

    if (copyPasswordButton) {

        copyPasswordButton.innerHTML =
            '<i class="bi bi-clipboard me-1"></i> Copy Password';

        copyPasswordButton.onclick = async function () {

            try {

                await navigator.clipboard.writeText(
                    customerLogin.temporary_password
                );

                this.innerHTML =
                    '<i class="bi bi-check-lg me-1"></i> Copied';

            } catch (error) {

                alert(
                    "Unable to copy password. Please copy it manually."
                );
            }
        };
    }


   // COPY LOGIN DETAILS

    const copyLoginDetailsButton =
        document.getElementById("copyLoginDetailsButton");

    if (copyLoginDetailsButton) {

        copyLoginDetailsButton.innerHTML =
            '<i class="bi bi-clipboard-check me-1"></i> Copy Login Details';

        copyLoginDetailsButton.onclick = async function () {

            const credentials =
                `Customer Name: ${account.customer_name}\n` +
                `Account Number: ${account.account_number}\n` +
                `Account Type: ${account.account_type}\n` +
                `Login Email: ${customerLogin.email}\n` +
                `Temporary Password: ${customerLogin.temporary_password}`;

            try {

                await navigator.clipboard.writeText(credentials);

                this.innerHTML =
                    '<i class="bi bi-check-lg me-1"></i> Copied Successfully';

            } catch (error) {

                alert(
                    "Unable to copy login details. Please copy them manually."
                );
            }
        };
    }


    successCard.scrollIntoView({
        behavior: "smooth",
        block: "center"
    });
}


/* HANDLE ACCOUNT FORM SUBMISSION */

async function handleSubmit(event) {

    event.preventDefault();

    hideFormMessage();

    if (successCard) {
        successCard.style.display = "none";
    }


    // Validate form
    const error = validateForm();

    if (error) {

        showFormMessage("danger", error);

        return;
    }


    // Prepare payload
    const payload = {

        customer_name: customerNameInput.value.trim(),

        account_number: accountNumberInput.value.trim(),

        email: emailInput.value.trim(),

        phone: phoneInput.value.trim(),

        nic: nicInput.value.trim().toUpperCase(),

        address: addressInput.value.trim(),

        account_type: accountTypeInput.value,

        opening_date: openingDateInput.value,

        initial_deposit: initialDepositInput.value.trim()
    };


    console.log("Account creation payload:", payload);


    const submitButton = accountForm.querySelector(
        'button[type="submit"]'
    );

    const originalButtonContent = submitButton.innerHTML;

    submitButton.disabled = true;

    submitButton.innerHTML =
        '<span class="spinner-border spinner-border-sm me-2"></span> Creating Account...';


    try {

        let result = await postAccount(payload);

        if (!result) return;


        // RETRY IF ACCOUNT NUMBER ALREADY EXISTS

        if (
            !result.success &&
            result.httpStatus === 409 &&
            /account number/i.test(result.message || "")
        ) {

            const newNumber = await fetchAccountNumber();

            if (!newNumber) return;

            payload.account_number = newNumber;

            accountNumberInput.value = newNumber;

            result = await postAccount(payload);

            if (!result) return;
        }


        // HANDLE SERVER ERROR

        if (!result.success) {

            showFormMessage(
                "danger",
                result.message || "Unable to create account."
            );

            return;
        }


        // CHECK SERVER RESPONSE

        const account = result.account;

        const customerLogin = result.customer_login;

        if (
            !account ||
            !customerLogin ||
            !customerLogin.temporary_password
        ) {

            showFormMessage(
                "warning",
                "Server response is incomplete. Check the database before trying again."
            );

            return;
        }

        // DISPLAY SUCCESS CARD

        displayAccountSuccess(
            account,
            customerLogin
        );


        // RESET FORM

        accountForm.reset();

        setOpeningDate();


        // GENERATE NEXT ACCOUNT NUMBER

        await generateAccountNumber();


        // REFRESH ACCOUNT TABLE

        await loadAccounts();

    } catch (error) {

        console.error("Create Account Error:", error);

        showFormMessage(
            "danger",
            "Cannot connect to the server. Please check your connection and try again."
        );

    } finally {

        submitButton.disabled = false;

        submitButton.innerHTML = originalButtonContent;
    }
}


/* LOAD ALL ACCOUNTS */

let allAccounts = [];

async function loadAccounts() {

    try {

        const result = await requestJson(
            GET_ACCOUNTS_API,
            {
                method: "GET"
            }
        );

        if (!result) return;

        if (!result.success) {

            if (accountsTableBody) {

                accountsTableBody.innerHTML = `
                    <tr>
                        <td colspan="7" class="text-center text-danger py-4">
                            ${escapeHtml(
                                result.message || "Unable to load accounts."
                            )}
                        </td>
                    </tr>
                `;
            }

            return;
        }


        allAccounts = Array.isArray(result.accounts)
            ? result.accounts
            : Array.isArray(result.data)
                ? result.data
                : [];


        updateAccountSummary(allAccounts);

        renderAccounts(allAccounts);

    } catch (error) {

        console.error("Load Accounts Error:", error);

        if (accountsTableBody) {

            accountsTableBody.innerHTML = `
                <tr>
                    <td colspan="7" class="text-center text-danger py-4">
                        Unable to connect to the server.
                    </td>
                </tr>
            `;
        }
    }
}


/* UPDATE SUMMARY CARDS */

function updateAccountSummary(accounts) {

    const total = accounts.length;

    const active = accounts.filter(account =>
        String(account.status || "").toUpperCase() === "ACTIVE"
    ).length;

    const totalBalance = accounts.reduce((sum, account) => {

        return sum + Number(account.balance || 0);

    }, 0);


    if (totalAccountsElement) {
        totalAccountsElement.textContent = total;
    }

    if (activeAccountsElement) {
        activeAccountsElement.textContent = active;
    }

    if (totalBalanceElement) {
        totalBalanceElement.textContent = formatMoney(totalBalance);
    }
}


/* RENDER ACCOUNT TABLE */

function renderAccounts(accounts) {

    if (!accountsTableBody) return;

    if (!accounts.length) {

        accountsTableBody.innerHTML = `
            <tr>
                <td colspan="7" class="empty-row text-center py-4">
                    <i class="bi bi-inbox fs-4 d-block mb-2"></i>
                    No customer accounts available yet.
                </td>
            </tr>
        `;

        return;
    }


    accountsTableBody.innerHTML = accounts.map(account => {

        const accountNumber = escapeHtml(account.account_number);

        const customerName = escapeHtml(account.customer_name);

        const email = escapeHtml(account.email);

        const phone = escapeHtml(account.phone);

        const accountType = escapeHtml(account.account_type);

        const openingDate = escapeHtml(account.opening_date);

        const balance = formatMoney(account.balance);


        const status = String(
            account.status || "ACTIVE"
        ).toUpperCase();


        let statusClass = "bg-success";

        if (status === "INACTIVE") {
            statusClass = "bg-warning text-dark";
        } else if (status === "CLOSED") {
            statusClass = "bg-secondary";
        }


        return `
            <tr>

                <td class="fw-semibold">
                    ${accountNumber}
                </td>

                <td>
                    <div class="fw-semibold">${customerName}</div>
                    <small class="text-secondary">${email}</small>
                    <br>
                    <small class="text-secondary">${phone}</small>
                </td>

                <td>${accountType}</td>

                <td>${openingDate}</td>

                <td class="fw-semibold">
                    LKR ${balance}
                </td>

                <td>
                    <span class="badge ${statusClass}">
                        ${escapeHtml(status)}
                    </span>
                </td>

                <td>
                    <button
                        type="button"
                        class="btn btn-sm btn-outline-primary view-account-btn"
                        data-account-number="${accountNumber}"
                        title="View account details"
                    >
                        <i class="bi bi-eye"></i>
                    </button>
                </td>

            </tr>
        `;

    }).join("");
}


/* ACCOUNT SEARCH */

function searchAccounts(searchValue) {

    const keyword = String(searchValue || "")
        .trim()
        .toLowerCase();

    if (!keyword) {

        renderAccounts(allAccounts);

        return;
    }


    const filteredAccounts = allAccounts.filter(account => {

        const name = String(
            account.customer_name || ""
        ).toLowerCase();

        const number = String(
            account.account_number || ""
        ).toLowerCase();

        const email = String(
            account.email || ""
        ).toLowerCase();

        const nic = String(
            account.nic || ""
        ).toLowerCase();


        return (
            name.includes(keyword) ||
            number.includes(keyword) ||
            email.includes(keyword) ||
            nic.includes(keyword)
        );
    });


    renderAccounts(filteredAccounts);
}


/* VIEW ACCOUNT DETAILS */

function viewAccountDetails(accountNumber) {

    const account = allAccounts.find(item =>
        String(item.account_number) === String(accountNumber)
    );

    if (!account) return;


    const details = [

        `Customer Name: ${account.customer_name || "-"}`,

        `Account Number: ${account.account_number || "-"}`,

        `Email: ${account.email || "-"}`,

        `Phone: ${account.phone || "-"}`,

        `NIC: ${account.nic || "-"}`,

        `Address: ${account.address || "-"}`,

        `Account Type: ${account.account_type || "-"}`,

        `Opening Date: ${account.opening_date || "-"}`,

        `Balance: LKR ${formatMoney(account.balance)}`,

        `Status: ${account.status || "-"}`

    ].join("\n");


    alert(details);
}


/* LOGOUT */

async function handleLogout(event) {

    event.preventDefault();

    const confirmed = confirm(
        "Are you sure you want to logout?"
    );

    if (!confirmed) return;


    try {

        const result = await requestJson(
            ACCOUNTS_LOGOUT_API,
            {
                method: "POST"
            }
        );


        if (result && result.success) {

            window.location.href = ACCOUNTS_LOGIN_PAGE;

            return;
        }


        alert(
            result?.message || "Unable to logout. Please try again."
        );

    } catch (error) {

        console.error("Logout Error:", error);

        alert("Unable to connect to the server.");
    }
}


/* EVENT LISTENERS */

// Account form
if (accountForm) {

    accountForm.addEventListener(
        "submit",
        handleSubmit
    );
}


// Generate account number
if (generateButton) {

    generateButton.addEventListener("click", function () {

        hideFormMessage();

        generateAccountNumber();
    });
}


// Reset form
if (accountForm) {

    accountForm.addEventListener("reset", function () {

        hideFormMessage();

        if (successCard) {
            successCard.style.display = "none";
        }

        setTimeout(function () {

            setOpeningDate();

            generateAccountNumber();

        }, 0);
    });
}


// Search field
if (searchAccountsInput) {

    searchAccountsInput.addEventListener("input", function () {

        if (topSearchInput) {
            topSearchInput.value = this.value;
        }

        searchAccounts(this.value);
    });
}


// Top search field
if (topSearchInput) {

    topSearchInput.addEventListener("input", function () {

        if (searchAccountsInput) {
            searchAccountsInput.value = this.value;
        }

        searchAccounts(this.value);
    });
}


// View account button
if (accountsTableBody) {

    accountsTableBody.addEventListener("click", function (event) {

        const button = event.target.closest(".view-account-btn");

        if (!button) return;

        viewAccountDetails(button.dataset.accountNumber);
    });
}


// Logout
if (logoutLink) {

    logoutLink.addEventListener(
        "click",
        handleLogout
    );
}


/* INITIAL PAGE LOAD */

document.addEventListener("DOMContentLoaded", function () {

    console.log("Account Management Page Loaded");

    setOpeningDate();

    if (accountNumberInput && !accountNumberInput.value) {
        generateAccountNumber();
    }

    loadAccounts();
});
