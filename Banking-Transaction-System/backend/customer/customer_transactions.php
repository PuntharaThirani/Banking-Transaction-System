<?php

require_once __DIR__ . "/../config/response.php";
require_once __DIR__ . "/../config/auth.php";
require_once __DIR__ . "/../config/db.php";

requireMethod("GET");
requireCustomer();

try {

    // Get logged-in customer's account ID
    $accountId = (int) $_SESSION["customer_account_id"];


    // 1. GET CUSTOMER ACCOUNT DETAILS

    $accStmt = $pdo->prepare("
        SELECT
            id,
            account_number,
            customer_name,
            account_type,
            balance
        FROM accounts
        WHERE id = :account_id
        LIMIT 1
    ");

    $accStmt->execute([
        ":account_id" => $accountId
    ]);

    $customer = $accStmt->fetch(PDO::FETCH_ASSOC);

    if (!$customer) {
        sendResponse(
            false,
            "Customer account not found.",
            [],
            404
        );
    }

    $accNo = $customer["account_number"];


    // 2. GET CUSTOMER TRANSACTION HISTORY

    $txnStmt = $pdo->prepare("
        SELECT
            t.transaction_id,
            t.transaction_type,
            t.from_account,
            t.to_account,
            t.amount,
            t.status,
            t.created_at,

            l.entry_type,
            l.balance_after

        FROM transactions t

        LEFT JOIN ledger_entries l
            ON l.transaction_id = t.transaction_id
            AND l.account_number = :ledger_account

        WHERE
            (
                t.from_account = :from_account
                OR
                t.to_account = :to_account
            )

        ORDER BY
            t.created_at DESC,
            t.id DESC
    ");

    $txnStmt->execute([
        ":ledger_account" => $accNo,
        ":from_account" => $accNo,
        ":to_account" => $accNo
    ]);

    $transactions = $txnStmt->fetchAll(PDO::FETCH_ASSOC);

  
    // 3. RETURN JSON RESPONSE

    sendResponse(
        true,
        "Transaction history loaded successfully.",
        [
            "customer" => $customer,
            "transactions" => $transactions
        ]
    );

} catch (Throwable $e) {

    error_log(
        "Customer Transactions Error: " . $e->getMessage()
    );

    sendResponse(
        false,
        "Unable to load transaction history.",
        [],
        500
    );
}
