<?php

require_once __DIR__ . "/../config/response.php";
require_once __DIR__ . "/../config/auth.php";
require_once __DIR__ . "/../config/db.php";

header("Content-Type: application/json");

// 1. CHECK REQUEST METHOD

requireMethod("GET");

// 2. CHECK ADMIN AUTHENTICATION

requireAdmin();

// 3. GENERATE ACCOUNT NUMBER

try {

    $stmt = $pdo->prepare(
        "SELECT id FROM accounts WHERE account_number = ? LIMIT 1"
    );

    $accountNumber = null;

    for ($i = 0; $i < 10; $i++) {

        // Generate a random 10-digit account number
        $generatedNumber = (string) random_int(
            1000000000,
            9999999999
        );

        $stmt->execute([$generatedNumber]);

        if (!$stmt->fetch(PDO::FETCH_ASSOC)) {
            $accountNumber = $generatedNumber;
            break;
        }
    }

    // 4. CHECK GENERATION RESULT

    if ($accountNumber === null) {

        sendResponse(
            false,
            "Unable to generate a unique account number. Please try again.",
            [],
            500
        );

        exit;
    }

    // 5. SUCCESS RESPONSE

    sendResponse(
        true,
        "Account number generated successfully.",
        [
            "account_number" => $accountNumber
        ]
    );

    exit;

} catch (Throwable $e) {

    error_log($e->getMessage());

    sendResponse(
        false,
        "Unable to generate account number.",
        [],
        500
    );

    exit;
}
