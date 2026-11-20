<?php

require_once __DIR__ . "/../config/response.php";
require_once __DIR__ . "/../config/auth.php";
require_once __DIR__ . "/../config/db.php";

header("Content-Type: application/json");

// 1. CHECK REQUEST METHOD

requireMethod("GET");

// 2. CHECK ADMIN AUTHENTICATION

requireAdmin();

// 3. GET ACCOUNT NUMBER
$accountNumber = trim($_GET["account_number"] ?? "");

// 4. VALIDATE ACCOUNT NUMBER
if (!preg_match("/^\d{4,16}$/", $accountNumber)) {

    sendResponse(
        false,
        "Invalid account number.",
        [],
        400
    );

    exit;
}

// 5. GET ACCOUNT DETAILS

try {

    $stmt = $pdo->prepare(
        "SELECT
            account_number,
            customer_name,
            email,
            phone,
            nic,
            address,
            account_type,
            opening_date,
            balance,
            created_at
         FROM accounts
         WHERE account_number = ?
         LIMIT 1"
    );

    $stmt->execute([$accountNumber]);

    $account = $stmt->fetch(PDO::FETCH_ASSOC);

    // 6. CHECK ACCOUNT EXISTS

    if (!$account) {

        sendResponse(
            false,
            "Account number does not exist.",
            ["code" => "INVALID_ACCOUNT"],
            404
        );

        exit;
    }

    // 7. SUCCESS RESPONSE

    sendResponse(
        true,
        "Account found successfully.",
        [
            "account" => $account
        ]
    );

    exit;

} catch (PDOException $e) {

    error_log($e->getMessage());

    sendResponse(
        false,
        "Unable to retrieve account details.",
        [],
        500
    );

    exit;
}
