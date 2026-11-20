
<?php

require_once __DIR__ . "/../config/response.php";
require_once __DIR__ . "/../config/auth.php";
require_once __DIR__ . "/../config/db.php";

requireMethod("POST");

$data = getJsonInput();

$email = strtolower(trim($data["email"] ?? ""));
$password = (string)($data["password"] ?? "");

if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $password === "") {
    sendResponse(false, "Please enter a valid email and password.", [], 400);
}

try {

    $stmt = $pdo->prepare("
        SELECT
            cu.id AS customer_user_id,
            cu.account_id,
            cu.email,
            cu.password_hash,
            cu.is_active,
            cu.must_change_password,
            a.account_number,
            a.customer_name,
            a.account_type,
            a.balance,
            a.status AS account_status
        FROM customer_users cu
        INNER JOIN accounts a ON a.id = cu.account_id
        WHERE LOWER(TRIM(cu.email)) = :email
        LIMIT 1
    ");

    $stmt->execute([":email" => $email]);

    $customer = $stmt->fetch(PDO::FETCH_ASSOC);

    // TEMPORARY DEBUGGING - Never log the actual password.
    error_log("CUSTOMER LOGIN DEBUG: " . json_encode([
        "email" => $email,
        "customer_found" => (bool)$customer,
        "hash_length" => $customer ? strlen($customer["password_hash"]) : null,
        "password_match" => $customer
            ? password_verify($password, $customer["password_hash"])
            : false
    ]));

    if (
        !$customer ||
        !password_verify($password, $customer["password_hash"])
    ) {
        sendResponse(false, "Invalid email or password.", [], 401);
    }

    if ((int)$customer["is_active"] !== 1) {
        sendResponse(
            false,
            "Your customer login account is inactive. Please contact the bank.",
            [],
            403
        );
    }

    if ($customer["account_status"] !== "ACTIVE") {
        sendResponse(
            false,
            "Your bank account is not active. Please contact the bank.",
            [],
            403
        );
    }

    startSecureSession();
    session_regenerate_id(true);

    unset(
        $_SESSION["admin_id"],
        $_SESSION["admin_email"],
        $_SESSION["admin_name"]
    );

    $_SESSION["customer_user_id"] = (int)$customer["customer_user_id"];
    $_SESSION["customer_account_id"] = (int)$customer["account_id"];
    $_SESSION["customer_email"] = $customer["email"];
    $_SESSION["customer_name"] = $customer["customer_name"];
    $_SESSION["customer_account_number"] = $customer["account_number"];
    $_SESSION["must_change_password"] = (int)$customer["must_change_password"];
    $_SESSION["last_activity"] = time();

    sendResponse(
        true,
        "Customer login successful.",
        [
            "customer" => [
                "id" => (int)$customer["customer_user_id"],
                "name" => $customer["customer_name"],
                "email" => $customer["email"],
                "account_number" => $customer["account_number"],
                "account_type" => $customer["account_type"],
                "balance" => (float)$customer["balance"]
            ]
        ]
    );

} catch (Throwable $e) {

    error_log("Customer Login Error: " . $e->getMessage());

    sendResponse(
        false,
        "Unable to process login. Please try again later.",
        [],
        500
    );
}
