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
            (SELECT COALESCE(SUM(balance), 0)
             FROM accounts) AS total_balance,

            (SELECT COUNT(*)
             FROM accounts) AS total_accounts,

            (SELECT COUNT(*)
             FROM transactions
             WHERE created_at >= CURDATE()
             AND created_at < CURDATE() + INTERVAL 1 DAY)
             AS today_transactions,

            (SELECT COUNT(*)
             FROM transactions
             WHERE status IN ('SUCCESS', 'ROLLED BACK'))
             AS completed_transactions,

            (SELECT COUNT(*)
             FROM error_logs)
             AS failed_transactions
    ";

    $s = $pdo->query($statsQuery)->fetch(PDO::FETCH_ASSOC);


    // 2. CALCULATE SUCCESS RATE

    $completed = (int)$s["completed_transactions"];
    $failed = (int)$s["failed_transactions"];

    $attempts = $completed + $failed;

    $successRate = $attempts > 0
        ? (int)round(($completed / $attempts) * 100)
        : 0;


    // 3. RECENT TRANSACTIONS

    $recentQuery = "
        SELECT
            transaction_id,
            transaction_type,
            account_number,
            DATE_FORMAT(created_at, '%Y-%m-%d')
                AS transaction_date,
            created_at,
            amount,
            status

        FROM transactions

        ORDER BY id DESC

        LIMIT 5
    ";

    $recent = $pdo->query($recentQuery)
                  ->fetchAll(PDO::FETCH_ASSOC);


    // 4. SEND RESPONSE

    sendResponse(true, "Dashboard data loaded successfully.", [

        "stats" => [

            "total_balance" =>
                (float)$s["total_balance"],

            "total_accounts" =>
                (int)$s["total_accounts"],

            "today_transactions" =>
                (int)$s["today_transactions"],

            "success_rate" =>
                $successRate,

            "failed_transactions" =>
                $failed

        ],

        "recent_transactions" => $recent

    ]);

    exit;

} catch (Throwable $e) {

    error_log("Dashboard Error: " . $e->getMessage());

    sendResponse(
        false,
        "Unable to load dashboard data.",
        [],
        500
    );

    exit;
}
