<?php

require_once __DIR__ . "/../config/response.php";
require_once __DIR__ . "/../config/auth.php";
require_once __DIR__ . "/../config/db.php";

requireMethod("GET");
requireCustomer();

try {
    $accountId = (int) $_SESSION["customer_account_id"];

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
        sendResponse(false, "Customer account not found.", [], 404);
    }

    $accNo = $customer["account_number"];

    $transactionStmt = $pdo->prepare("
        SELECT
            transaction_id,
            transaction_type,
            from_account,
            to_account,
            amount,
            status,
            failure_reason,
            created_at
        FROM transactions
        WHERE from_account = :acc1 OR to_account = :acc2
        ORDER BY created_at DESC, id DESC
        LIMIT 5
    ");
    $transactionStmt->execute([
        ":acc1" => $accNo,
        ":acc2" => $accNo
    ]);

    $transactions = $transactionStmt->fetchAll(PDO::FETCH_ASSOC);

    sendResponse(
        true,
        "Customer dashboard loaded successfully.",
        [
            "customer" => $customer,
            "recent_transactions" => $transactions
        ]
    );
} catch (PDOException $e) {
    error_log("Customer Dashboard Error: " . $e->getMessage());
    sendResponse(
        false,
        "Unable to load dashboard information.",
        [],
        500
    );
}