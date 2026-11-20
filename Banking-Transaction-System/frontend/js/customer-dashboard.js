document.addEventListener("DOMContentLoaded", function () {

    // 1. API CONFIGURATION

    const API_BASE = "../backend/customer";


    // 2. HTML ELEMENTS

    const customerNameTop = document.getElementById("customerNameTop");
    const welcomeName = document.getElementById("welcomeName");

    const accountNumber = document.getElementById("accountNumber");
    const accountType = document.getElementById("accountType");
    const accountBalance = document.getElementById("accountBalance");

    const customerName = document.getElementById("customerName");
    const customerEmail = document.getElementById("customerEmail");
    const customerAccountType = document.getElementById("customerAccountType");

    const recentTransactions = document.getElementById(
        "customerRecentTransactions"
    );

    const logoutButton = document.getElementById("logoutButton");


    // 3. HELPER FUNCTIONS

    function escapeHTML(value) {

        return String(value ?? "").replace(/[&<>"']/g, function (character) {

            const entities = {
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#039;"
            };

            return entities[character];

        });

    }


    function formatMoney(amount) {

        const number = Number(amount);

        if (!Number.isFinite(number)) {
            return "0.00";
        }

        return number.toLocaleString("en-LK", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });

    }


    function formatDate(dateValue) {

        if (!dateValue) {
            return "N/A";
        }

        // MySQL datetime: YYYY-MM-DD HH:mm:ss
        const date = new Date(
            String(dateValue).replace(" ", "T")
        );

        if (Number.isNaN(date.getTime())) {
            return "N/A";
        }

        return date.toLocaleString("en-LK", {
            year: "numeric",
            month: "short",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit"
        });

    }


    function showTransactionMessage(message) {

        if (!recentTransactions) return;

        recentTransactions.innerHTML = `
            <tr>
                <td colspan="5" class="empty-message">
                    ${escapeHTML(message)}
                </td>
            </tr>
        `;

    }


    // 4. API REQUEST FUNCTION

    async function customerRequest(url, options = {}) {

        const response = await fetch(url, {
            ...options,
            credentials: "same-origin",
            headers: {
                "Accept": "application/json",
                ...(options.headers || {})
            }
        });

        let result;

        try {
            result = await response.json();
        } catch {
            throw new Error("Invalid server response.");
        }


        // Customer session expired or not logged in
        if (response.status === 401) {

            window.location.replace("customer-login.html");

            throw new Error("Please login again.");

        }


        if (!response.ok || !result.success) {

            throw new Error(
                result.message || "Unable to load customer information."
            );

        }

        return result;

    }


    // 5. LOAD CUSTOMER DASHBOARD

    async function loadCustomerDashboard() {

        try {

            if (recentTransactions) {
                showTransactionMessage("Loading transactions...");
            }

            const result = await customerRequest(
                `${API_BASE}/customer_dashboard.php`,
                {
                    method: "GET"
                }
            );


            // Backend should return:
            // result.customer
            // result.recent_transactions

            const customer = result.customer || {};
            const transactions = result.recent_transactions || [];


            // CUSTOMER INFORMATION

            const name = customer.customer_name || "Customer";
            const email = customer.email || "N/A";
            const number = customer.account_number || "N/A";
            const type = customer.account_type || "N/A";
            const balance = customer.balance ?? 0;


            if (customerNameTop) {
                customerNameTop.textContent = name;
            }

            if (welcomeName) {
                welcomeName.textContent = `Welcome back, ${name}!`;
            }

            if (accountNumber) {
                accountNumber.textContent = number;
            }

            if (accountType) {
                accountType.textContent = type;
            }

            if (accountBalance) {
                accountBalance.textContent = formatMoney(balance);
            }

            if (customerName) {
                customerName.textContent = name;
            }

            if (customerEmail) {
                customerEmail.textContent = email;
            }

            if (customerAccountType) {
                customerAccountType.textContent = type;
            }


            // RECENT TRANSACTIONS

            displayRecentTransactions(transactions);


        } catch (error) {

            console.error("Customer Dashboard Error:", error);

            if (recentTransactions) {
                showTransactionMessage(error.message);
            }

            if (
                error.message !== "Please login again." &&
                accountBalance
            ) {
                accountBalance.textContent = "--";
            }

        }

    }


    // 6. DISPLAY RECENT TRANSACTIONS

    function displayRecentTransactions(transactions) {

        if (!recentTransactions) return;

        if (!Array.isArray(transactions) || transactions.length === 0) {

            showTransactionMessage("No transactions found.");

            return;

        }


        recentTransactions.innerHTML = transactions
            .slice(0, 5)
            .map(function (transaction) {

                const transactionId = escapeHTML(
                    transaction.transaction_id || "N/A"
                );

                const type = escapeHTML(
                    transaction.transaction_type || "N/A"
                );

                const date = escapeHTML(
                    formatDate(transaction.created_at)
                );

                const amount = formatMoney(transaction.amount);

                const status = String(
                    transaction.status || "PENDING"
                ).toUpperCase();


                let statusClass = "status-failed";

                if (status === "SUCCESS") {
                    statusClass = "status-success";
                } else if (status === "ROLLED BACK") {
                    statusClass = "status-rollback";
                }


                return `
                    <tr>
                        <td>${transactionId}</td>
                        <td>${type}</td>
                        <td>${date}</td>
                        <td>LKR ${amount}</td>
                        <td>
                            <span class="status ${statusClass}">
                                ${escapeHTML(status)}
                            </span>
                        </td>
                    </tr>
                `;

            })
            .join("");

    }


    // 7. CUSTOMER LOGOUT

    if (logoutButton) {

        logoutButton.addEventListener("click", async function (event) {

            event.preventDefault();

            if (!confirm("Are you sure you want to logout?")) {
                return;
            }

            logoutButton.style.pointerEvents = "none";

            try {

                const result = await customerRequest(
                    `${API_BASE}/customer_logout.php`,
                    {
                        method: "POST"
                    }
                );

                if (result.success) {
                    window.location.replace("customer-login.html");
                }

            } catch (error) {

                console.error("Customer Logout Error:", error);

                alert(
                    "Unable to logout. Please try again."
                );

                logoutButton.style.pointerEvents = "auto";

            }

        });

    }


    // 8. QUICK ACTIONS

    const depositAction = document.getElementById("depositAction");
    const withdrawAction = document.getElementById("withdrawAction");


    if (depositAction) {

        depositAction.addEventListener("click", function (event) {

            event.preventDefault();

            alert("Deposit module will be connected with Member 2's module.");

        });

    }


    if (withdrawAction) {

        withdrawAction.addEventListener("click", function (event) {

            event.preventDefault();

            alert("Withdrawal module will be connected with Member 2's module.");

        });

    }


   
    // 9. INITIALIZE DASHBOARD
   

    loadCustomerDashboard();

});
