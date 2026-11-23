
<?php

require_once __DIR__ . "/../config/response.php";
require_once __DIR__ . "/../config/auth.php";
require_once __DIR__ . "/../config/db.php";

requireMethod("GET");
requireCustomer();

try {

    // 1. Get logged-in customer account ID

    $accountId = (int) $_SESSION["customer_account_id"];

    // 2. Get customer account details

    $accountStmt = $pdo->prepare("
        SELECT
            id,
            account_number,
            customer_name,
            email,
            account_type,
            balance
        FROM accounts
        WHERE id = ?
        LIMIT 1
    ");

    $accountStmt->execute([$accountId]);

    $customer = $accountStmt->fetch(PDO::FETCH_ASSOC);

    if (!$customer) {
        sendResponse(
            false,
            "Customer account not found.",
            [],
            404
        );
    }

    // 3. Get recent transactions separately

    $transactions = [];

    try {

        $accNo = $customer["account_number"];

        $transactionStmt = $pdo->prepare("
            SELECT
                transaction_id,
                transaction_type,
                from_account,
                to_account,
                amount,
                status,
                created_at
            FROM transactions
            WHERE from_account = :acc1
               OR to_account = :acc2
            ORDER BY created_at DESC
            LIMIT 5
        ");

        $transactionStmt->execute([
            ":acc1" => $accNo,
            ":acc2" => $accNo
        ]);

        $transactions = $transactionStmt->fetchAll(PDO::FETCH_ASSOC);

    } catch (PDOException $e) {

        // Transaction query error should not stop account details
        error_log(
            "Customer Transactions Error: " . $e->getMessage()
        );

        $transactions = [];
    }

    // 4. Return dashboard data

    sendResponse(
        true,
        "Customer dashboard loaded successfully.",
        [
            "customer" => $customer,
            "recent_transactions" => $transactions
        ]
    );

} catch (PDOException $e) {

    error_log(
        "Customer Dashboard Database Error: " . $e->getMessage()
    );

    sendResponse(
        false,
        "Unable to load customer account information.",
        [],
        500
    );
}
