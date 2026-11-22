<?php

require_once __DIR__ . "/../config/response.php";
require_once __DIR__ . "/../config/auth.php";
require_once __DIR__ . "/../config/db.php";

requireMethod("GET");
requireCustomer();

try {
    $accountId = (int) $_SESSION["customer_account_id"];

    $accStmt = $pdo->prepare("
        SELECT id, account_number, customer_name, account_type, balance
        FROM accounts
        WHERE id = ?
        LIMIT 1
    ");
    $accStmt->execute([$accountId]);
    $customer = $accStmt->fetch(PDO::FETCH_ASSOC);

    if (!$customer) {
        sendResponse(false, "Customer account not found.", [], 404);
    }

    $accNo = $customer["account_number"];

    $txnStmt = $pdo->prepare("
        SELECT
            t.transaction_id,
            t.transaction_type,
            t.from_account,
            t.to_account,
            t.amount,
            t.status,
            t.failure_reason,
            t.created_at,
            l.entry_type,
            l.balance_after
        FROM transactions t
        LEFT JOIN ledger_entries l
            ON l.transaction_id = t.transaction_id
           AND l.account_number = :ledger_acc
        WHERE t.from_account = :from_acc OR t.to_account = :to_acc
        ORDER BY t.created_at DESC, t.id DESC
    ");
    $txnStmt->execute([
        ":ledger_acc" => $accNo,
        ":from_acc"   => $accNo,
        ":to_acc"     => $accNo
    ]);

    $rows = $txnStmt->fetchAll(PDO::FETCH_ASSOC);

    sendResponse(true, "Transaction history loaded successfully.", [
        "customer"     => $customer,
        "transactions" => $rows
    ]);
} catch (Throwable $e) {
    error_log("Customer Transactions Error: " . $e->getMessage());
    sendResponse(false, "Unable to load transaction history.", [], 500);
}