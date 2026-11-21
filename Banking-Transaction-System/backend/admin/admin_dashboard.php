<?php

require_once __DIR__ . "/../config/response.php";
require_once __DIR__ . "/../config/auth.php";
require_once __DIR__ . "/../config/db.php";

header("Content-Type: application/json");

requireMethod("GET");
requireAdmin();

try {

    // 1. DASHBOARD STATISTICS

    $statsQuery = "
        SELECT
            (SELECT COUNT(*) FROM accounts) AS total_accounts,

            (SELECT COALESCE(SUM(balance), 0)
             FROM accounts) AS total_balance,

            (SELECT COUNT(*) FROM transactions)
             AS total_transactions,

            (SELECT COUNT(*)
             FROM transactions
             WHERE status = 'SUCCESS')
             AS successful_transactions,

            (SELECT COUNT(*)
             FROM transactions
             WHERE status = 'ROLLED_BACK')
             AS rolled_back_transactions,

            (SELECT COUNT(*)
             FROM transactions
             WHERE created_at >= CURDATE()
             AND created_at < CURDATE() + INTERVAL 1 DAY)
             AS today_transactions,

            (SELECT COUNT(*) FROM error_logs)
             AS failed_transactions
    ";

    $stats = $pdo->query($statsQuery)->fetch(PDO::FETCH_ASSOC);


    // 2. LATEST 5 TRANSACTIONS

    $recentQuery = "
        SELECT
            transaction_id,
            transaction_type,
            CONCAT_WS(' -> ', from_account, to_account) AS account_number,
            amount,
            status,
            created_at

        FROM transactions

        ORDER BY id DESC

        LIMIT 5
    ";

    $recent = $pdo->query($recentQuery)
                  ->fetchAll(PDO::FETCH_ASSOC);


    // 3. LATEST 10 FAILED ATTEMPTS

    $failedQuery = "
        SELECT
            transaction_id,
            error_code,
            message AS reason,
            from_account,
            to_account,
            amount,
            created_at

        FROM error_logs

        ORDER BY id DESC

        LIMIT 10
    ";

    $failed = $pdo->query($failedQuery)
                  ->fetchAll(PDO::FETCH_ASSOC);


    // 4. SEND RESPONSE

    sendResponse(true, "Admin dashboard data loaded successfully.", [

        "stats" => [

            "total_accounts" =>
                (int)$stats["total_accounts"],

            "total_balance" =>
                $stats["total_balance"],

            "total_transactions" =>
                (int)$stats["total_transactions"],

            "successful_transactions" =>
                (int)$stats["successful_transactions"],

            "rolled_back_transactions" =>
                (int)$stats["rolled_back_transactions"],

            "today_transactions" =>
                (int)$stats["today_transactions"],

            "failed_transactions" =>
                (int)$stats["failed_transactions"]

        ],

        "recent_transactions" => $recent,

        "failed_transactions" => $failed

    ]);

    exit;

} catch (Throwable $e) {

    error_log("Admin Dashboard Error: " . $e->getMessage());

    sendResponse(
        false,
        "Unable to load admin dashboard.",
        [],
        500
    );

    exit;
}