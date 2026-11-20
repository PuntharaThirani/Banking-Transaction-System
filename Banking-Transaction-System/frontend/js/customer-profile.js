
document.addEventListener("DOMContentLoaded", function () {

    const API_URL = "../backend/customer/customer_profile.php";


    const profileName = document.getElementById("profileName");
    const profileEmail = document.getElementById("profileEmail");

    const customerNameTop = document.getElementById("customerNameTop");

    const customerFullName = document.getElementById("customerFullName");
    const customerEmail = document.getElementById("customerEmail");
    const customerPhone = document.getElementById("customerPhone");
    const customerNIC = document.getElementById("customerNIC");
    const customerAddress = document.getElementById("customerAddress");

    const customerAccountNumber = document.getElementById("customerAccountNumber");
    const customerAccountType = document.getElementById("customerAccountType");
    const customerOpeningDate = document.getElementById("customerOpeningDate");
    const customerBalance = document.getElementById("customerBalance");

    const logoutButton = document.getElementById("logoutButton");

    // 3. HELPER FUNCTIONS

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

        const date = new Date(
            String(dateValue).replace(" ", "T")
        );

        if (Number.isNaN(date.getTime())) {
            return "N/A";
        }

        return date.toLocaleDateString("en-LK", {
            year: "numeric",
            month: "long",
            day: "2-digit"
        });

    }


  
    // 4. API REQUEST FUNCTION

    async function sendRequest() {

        const response = await fetch(API_URL, {
            method: "GET",
            credentials: "same-origin",
            headers: {
                "Accept": "application/json"
            }
        });


        let result;

        try {
            result = await response.json();
        } catch {
            throw new Error("Invalid server response.");
        }


        if (response.status === 401) {

            window.location.replace("customer-login.html");

            throw new Error("Session expired. Please login again.");

        }


        if (!response.ok || !result.success) {

            throw new Error(
                result.message || "Unable to load customer profile."
            );

        }

        return result;

    }

    // 5. LOAD CUSTOMER PROFILE

    async function loadCustomerProfile() {

        try {

            const result = await sendRequest();

            const customer = result.customer || {};


            // PERSONAL INFORMATION

            const name = customer.customer_name || "N/A";
            const email = customer.email || "N/A";
            const phone = customer.phone || "N/A";
            const nic = customer.nic || "N/A";
            const address = customer.address || "N/A";


            if (profileName) {
                profileName.textContent = name;
            }

            if (profileEmail) {
                profileEmail.textContent = email;
            }

            if (customerNameTop) {
                customerNameTop.textContent = name;
            }

            if (customerFullName) {
                customerFullName.textContent = name;
            }

            if (customerEmail) {
                customerEmail.textContent = email;
            }

            if (customerPhone) {
                customerPhone.textContent = phone;
            }

            if (customerNIC) {
                customerNIC.textContent = nic;
            }

            if (customerAddress) {
                customerAddress.textContent = address;
            }


            // BANK ACCOUNT INFORMATION

            if (customerAccountNumber) {
                customerAccountNumber.textContent =
                    customer.account_number || "N/A";
            }

            if (customerAccountType) {
                customerAccountType.textContent =
                    customer.account_type || "N/A";
            }

            if (customerOpeningDate) {
                customerOpeningDate.textContent =
                    formatDate(customer.opening_date);
            }

            if (customerBalance) {
                customerBalance.textContent =
                    formatMoney(customer.balance);
            }


        } catch (error) {

            console.error("Customer Profile Error:", error);

            alert(error.message);

            if (
                error.message.includes("Session expired") ||
                error.message.includes("login again")
            ) {
                return;
            }

        }

    }


    // 6. CUSTOMER LOGOUT

    if (logoutButton) {

        logoutButton.addEventListener("click", async function (event) {

            event.preventDefault();

            const confirmLogout = confirm(
                "Are you sure you want to logout?"
            );

            if (!confirmLogout) {
                return;
            }

            logoutButton.style.pointerEvents = "none";

            try {

                const response = await fetch(
                    "../backend/customer/customer_logout.php",
                    {
                        method: "POST",
                        credentials: "same-origin",
                        headers: {
                            "Accept": "application/json"
                        }
                    }
                );


                const result = await response.json();


                if (!response.ok || !result.success) {

                    throw new Error(
                        result.message || "Logout failed."
                    );

                }


                window.location.replace("customer-login.html");

            } catch (error) {

                console.error("Logout Error:", error);

                alert(error.message);

                logoutButton.style.pointerEvents = "auto";

            }

        });

    }


    // 7. INITIALIZE PROFILE

    loadCustomerProfile();

});
