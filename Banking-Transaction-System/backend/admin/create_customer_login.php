
<?php

require_once __DIR__ . "/../config/response.php";
require_once __DIR__ . "/../config/auth.php";
require_once __DIR__ . "/../config/db.php";

// Only POST requests are allowed
requireMethod("POST");

// Only logged-in admins can create customer login accounts
requireAdmin();

$data = getJsonInput();

$accountNumber = trim($data["account_number"] ?? "");

if ($accountNumber === "") {
    sendResponse(false, "Please select a valid bank account.", [], 400);
}

try {

    // 1. Find the selected bank account
    $accountStmt = $pdo->prepare("
        SELECT id, account_number, customer_name, email
        FROM accounts
        WHERE account_number = :account_number
        LIMIT 1
    ");

    $accountStmt->execute([
        ":account_number" => $accountNumber
    ]);

    $account = $accountStmt->fetch(PDO::FETCH_ASSOC);

    if (!$account) {
        sendResponse(false, "Bank account not found.", [], 404);
    }

    // 2. Validate customer email
    $email = trim($account["email"] ?? "");

    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        sendResponse(
            false,
            "This bank account does not have a valid email address. Update the customer details first.",
            [],
            400
        );
    }

    // 3. Check whether this bank account already has a login
    $checkStmt = $pdo->prepare("
        SELECT id
        FROM customer_users
        WHERE account_id = :account_id
           OR email = :email
        LIMIT 1
    ");

    $checkStmt->execute([
        ":account_id" => $account["id"],
        ":email" => $email
    ]);

    if ($checkStmt->fetch()) {
        sendResponse(
            false,
            "A customer login account already exists for this bank account or email.",
            [],
            409
        );
    }

    // 4. Generate a secure random temporary password
    $temporaryPassword = rtrim(
        strtr(base64_encode(random_bytes(18)), "+/", "-_"),
        "="
    );

    // 5. Hash the password before storing it
    $passwordHash = password_hash(
        $temporaryPassword,
        PASSWORD_DEFAULT
    );

    if ($passwordHash === false) {
        sendResponse(
            false,
            "Unable to secure the temporary password.",
            [],
            500
        );
    }

    // 6. Create customer login account
    $pdo->beginTransaction();

    $insertStmt = $pdo->prepare("
        INSERT INTO customer_users
            (account_id, email, password_hash, must_change_password, is_active)
        VALUES
            (:account_id, :email, :password_hash, 1, 1)
    ");

    $insertStmt->execute([
        ":account_id" => $account["id"],
        ":email" => $email,
        ":password_hash" => $passwordHash
    ]);

    $customerUserId = (int) $pdo->lastInsertId();

    $pdo->commit();

    // 7. Return the temporary password only once
    sendResponse(
        true,
        "Customer login account created successfully.",
        [
            "customer_user_id" => $customerUserId,
            "customer_name" => $account["customer_name"],
            "account_number" => $account["account_number"],
            "email" => $email,
            "temporary_password" => $temporaryPassword,
            "must_change_password" => true
        ],
        201
    );

} catch (PDOException $e) {

    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }

    // Do not expose database errors to the browser
    error_log("Create Customer Login Error: " . $e->getMessage());

    // Handle duplicate account/email conflicts
    if ($e->getCode() === "23000") {
        sendResponse(
            false,
            "A login account already exists for this customer or email.",
            [],
            409
        );
    }

    sendResponse(
        false,
        "Unable to create customer login account. Please try again.",
        [],
        500
    );

} catch (Throwable $e) {

    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }

    error_log("Create Customer Login Error: " . $e->getMessage());

    sendResponse(
        false,
        "An unexpected error occurred.",
        [],
        500
    );
}
?>
