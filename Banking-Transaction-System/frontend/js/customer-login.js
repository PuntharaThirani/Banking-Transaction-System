document.addEventListener("DOMContentLoaded", () => {

    const form = document.getElementById("customerLoginForm");
    const emailInput = document.getElementById("customerEmail");
    const passwordInput = document.getElementById("customerPassword");
    const loginButton = document.getElementById("loginButton");
    const loginMessage = document.getElementById("loginMessage");

    const togglePassword = document.getElementById("togglePassword");
    const eyeIcon = document.getElementById("eyeIcon");

    function showMessage(message, type = "danger") {
        loginMessage.textContent = message;
        loginMessage.className = `alert alert-${type}`;
        loginMessage.classList.remove("d-none");
    }

    // Show / Hide password
    if (togglePassword) {
        togglePassword.addEventListener("click", () => {

            const isPassword = passwordInput.type === "password";

            passwordInput.type = isPassword ? "text" : "password";

            if (eyeIcon) {
                eyeIcon.className = isPassword
                    ? "bi bi-eye-slash"
                    : "bi bi-eye";
            }
        });
    }

    // Customer login
    form.addEventListener("submit", async (event) => {

        event.preventDefault();

        loginMessage.classList.add("d-none");

        const email = emailInput.value.trim();
        const password = passwordInput.value;

        if (!email || !password) {
            showMessage("Please enter your email and password.");
            return;
        }

        loginButton.disabled = true;
        loginButton.textContent = "Logging in...";

        try {

            const response = await fetch(
                "../backend/customer/customer_login.php",
                {
                    method: "POST",
                    credentials: "same-origin",
                    headers: {
                        "Content-Type": "application/json",
                        "Accept": "application/json"
                    },
                    body: JSON.stringify({
                        email: email,
                        password: password
                    })
                }
            );

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || "Login failed.");
            }

            showMessage("Login successful. Redirecting...", "success");

            // Temporary password login goes directly to dashboard
            window.location.href = "customer-dashboard.html";

        } catch (error) {

            console.error("Customer Login Error:", error);
            showMessage(error.message);

        } finally {

            loginButton.disabled = false;
            loginButton.textContent = "Login";
        }

    });

});
