
const API_BASE = "../backend";

document.addEventListener("DOMContentLoaded", () => {

    const form = document.getElementById("createCustomerLoginForm");
    const accountSelect = document.getElementById("accountNumber");
    const customerName = document.getElementById("customerName");
    const customerEmail = document.getElementById("customerEmail");
    const messageBox = document.getElementById("messageBox");
    const createButton = document.getElementById("createButton");
    const resultBox = document.getElementById("resultBox");

    let accounts = [];

    // Display messages
    function showMessage(message, type = "danger") {
        messageBox.className = `alert alert-${type}`;
        messageBox.textContent = message;
        messageBox.classList.remove("d-none");
    }

    function hideMessage() {
        messageBox.classList.add("d-none");
    }

    // Load existing bank accounts
    async function loadAccounts() {

        accountSelect.innerHTML =
            '<option value="">Loading accounts...</option>';

        try {
            const response = await fetch(
                `${API_BASE}/accounts/get_accounts.php`,
                {
                    method: "GET",
                    credentials: "same-origin",
                    headers: {
                        "Accept": "application/json"
                    }
                }
            );

            const result = await response.json();

            if (response.status === 401) {
                window.location.href = "admin-login.html";
                return;
            }

            if (!response.ok || !result.success) {
                throw new Error(result.message || "Unable to load accounts.");
            }

            accounts = Array.isArray(result.accounts)
                ? result.accounts
                : [];

            accountSelect.innerHTML =
                '<option value="">Select Bank Account</option>';

            if (accounts.length === 0) {
                accountSelect.innerHTML =
                    '<option value="">No bank accounts available</option>';
                return;
            }

            accounts.forEach(account => {

                const option = document.createElement("option");

                option.value = account.account_number;

                option.textContent =
                    `${account.account_number} - ${account.customer_name}`;

                accountSelect.appendChild(option);

            });

        } catch (error) {

            console.error("Load Accounts Error:", error);

            accountSelect.innerHTML =
                '<option value="">Unable to load accounts</option>';

            showMessage(error.message);

        }
    }

    // Display selected customer details
    accountSelect.addEventListener("change", () => {

        hideMessage();
        resultBox.style.display = "none";

        const selectedAccount = accounts.find(
            account => account.account_number === accountSelect.value
        );

        if (!selectedAccount) {
            customerName.value = "";
            customerEmail.value = "";
            return;
        }

        customerName.value = selectedAccount.customer_name || "";
        customerEmail.value = selectedAccount.email || "";

        if (!selectedAccount.email) {
            showMessage(
                "This bank account does not have an email address. Update the customer account details first.",
                "warning"
            );
        }
    });

    // Create customer login account
    form.addEventListener("submit", async (event) => {

        event.preventDefault();

        hideMessage();
        resultBox.style.display = "none";

        const accountNumber = accountSelect.value;

        if (!accountNumber) {
            showMessage("Please select a bank account.");
            return;
        }

        const selectedAccount = accounts.find(
            account => account.account_number === accountNumber
        );

        if (!selectedAccount || !selectedAccount.email) {
            showMessage("A valid customer email address is required.");
            return;
        }

        createButton.disabled = true;
        createButton.innerHTML =
            '<span class="spinner-border spinner-border-sm me-2"></span>Creating...';

        try {

            const response = await fetch(
                `${API_BASE}/admin/create_customer_login.php`,
                {
                    method: "POST",
                    credentials: "same-origin",
                    headers: {
                        "Content-Type": "application/json",
                        "Accept": "application/json"
                    },
                    body: JSON.stringify({
                        account_number: accountNumber
                    })
                }
            );

            const result = await response.json();

            if (response.status === 401) {
                window.location.href = "admin-login.html";
                return;
            }

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message || "Unable to create customer login."
                );
            }

            // Display credentials returned once by the backend
            const email = result.email || selectedAccount.email;
            const temporaryPassword = result.temporary_password;

            if (!temporaryPassword) {
                throw new Error(
                    "Login may have been created, but the temporary password was not returned. Contact the system administrator before retrying."
                );
            }

            document.getElementById("resultEmail").textContent = email;

            document.getElementById("temporaryPassword").value =
                temporaryPassword;

            resultBox.style.display = "block";

            showMessage(
                "Customer login account created successfully.",
                "success"
            );

            form.reset();
            customerName.value = "";
            customerEmail.value = "";

            // Remove the account from the available list after creation
            await loadAccounts();

        } catch (error) {

            console.error("Create Customer Login Error:", error);
            showMessage(error.message);

        } finally {

            createButton.disabled = false;

            createButton.innerHTML =
                '<i class="bi bi-person-check me-2"></i>Create Login Account';

        }

    });

    // Copy temporary password
    document.getElementById("copyPasswordButton")
        .addEventListener("click", async () => {

            const password =
                document.getElementById("temporaryPassword").value;

            try {
                await navigator.clipboard.writeText(password);
                showMessage("Temporary password copied.", "success");
            } catch {
                showMessage("Unable to copy password. Please copy it manually.", "warning");
            }
        });

    // Copy complete credentials
    document.getElementById("copyCredentialsButton")
        .addEventListener("click", async () => {

            const email =
                document.getElementById("resultEmail").textContent;

            const password =
                document.getElementById("temporaryPassword").value;

            const credentials =
                `Customer Email: ${email}\nTemporary Password: ${password}`;

            try {
                await navigator.clipboard.writeText(credentials);
                showMessage("Customer credentials copied.", "success");
            } catch {
                showMessage("Unable to copy credentials.", "warning");
            }
        });

    // Initial loading
    loadAccounts();

});
