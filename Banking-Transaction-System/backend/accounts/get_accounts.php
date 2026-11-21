<?php

require_once __DIR__ . "/../config/response.php";
require_once __DIR__ . "/../config/auth.php";
require_once __DIR__ . "/../config/db.php";

header("Content-Type: application/json");

// 1. CHECK REQUEST METHOD

requireMethod("GET");

// 2. CHECK ADMIN AUTHENTICATION

//requireAdmin();

try {

    // 3. GET ALL ACCOUNTS

    $accounts = $pdo->query(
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
         ORDER BY id DESC"
    )->fetchAll(PDO::FETCH_ASSOC);

    // 4. GET ACCOUNT SUMMARY

    $summary = $pdo->query(
        "SELECT
            COUNT(*) AS total_accounts,
            COALESCE(SUM(balance), 0) AS total_balance
         FROM accounts"
    )->fetch(PDO::FETCH_ASSOC);

    // 5. SEND RESPONSE

    sendResponse(true, "Accounts retrieved successfully.", [

        "accounts" => $accounts,

        "total_accounts" => (int)$summary["total_accounts"],

        // No status column currently exists.
        // All accounts are temporarily counted as active.
        "active_accounts" => (int)$summary["total_accounts"],

        "total_balance" => (float)$summary["total_balance"]

    ]);

    exit;

} catch (PDOException $e) {

    error_log($e->getMessage());

    sendResponse(
        false,
        "Unable to retrieve accounts.",
        [],
        500
    );

    exit;
}
