
<?php

require_once __DIR__ . "/../config/db.php";
require_once __DIR__ . "/../config/response.php";
require_once __DIR__ . "/generate_txn_id.php";


// 1. Check Request Method


if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    sendResponse(false, "Only POST method is allowed.", [], 405);
}


// 2. Get Input

$input = getJsonInput();

if (empty($input) && !empty($_POST)) {
    $input = $_POST;
}

$accountNumber = trim((string)($input["account_number"] ?? ""));
$rawAmount = $input["amount"] ?? null;
$customTxnId = trim((string)($input["transaction_id"] ?? ""));

$txnId = null;
$amount = 0;


// 3. Basic Validation

if ($accountNumber === "") {
    sendResponse(
        false,
        "Account number is required.",
        ["code" => "ERR_INVALID_ACCOUNT"],
        400
    );
}

if (
    $rawAmount === null ||
    $rawAmount === "" ||
    is_bool($rawAmount) ||
    !is_numeric($rawAmount)
) {
    sendResponse(
        false,
        "Amount must be a valid number.",
        ["code" => "ERR_INVALID_AMOUNT"],
        400
    );
}

$amountStr = trim((string)$rawAmount);

if (!preg_match('/^\d+(\.\d{1,2})?$/', $amountStr)) {
    sendResponse(
        false,
        "Amount cannot have more than 2 decimal places.",
        ["code" => "ERR_INVALID_AMOUNT"],
        400
    );
}

$amount = (float)$amountStr;

if (!is_finite($amount) || $amount <= 0) {
    sendResponse(
        false,
        "Withdrawal amount must be greater than 0.",
        ["code" => "ERR_INVALID_AMOUNT"],
        400
    );
}

if (
    $customTxnId !== "" &&
    !preg_match('/^[A-Za-z0-9_-]{3,50}$/', $customTxnId)
) {
    sendResponse(
        false,
        "Invalid transaction ID format.",
        ["code" => "ERR_INVALID_TXN_ID"],
        400
    );
}

// 4. Generate Transaction ID

try {

    $txnId = $customTxnId !== ""
        ? strtoupper($customTxnId)
        : generateTransactionId($pdo);

    // Check duplicate transaction ID

    $dupStmt = $pdo->prepare("
        SELECT id
        FROM transactions
        WHERE transaction_id = :txn_id
        LIMIT 1
    ");

    $dupStmt->execute([
        ":txn_id" => $txnId
    ]);

    if ($dupStmt->fetch()) {
        sendResponse(
            false,
            "Transaction ID '{$txnId}' has already been used.",
            [
                "code" => "ERR_DUPLICATE_TXN_ID",
                "transaction_id" => $txnId
            ],
            409
        );
    }


    // 5. Start Database Transaction

    $pdo->beginTransaction();

    // Lock account row

    $accStmt = $pdo->prepare("
        SELECT
            id,
            account_number,
            customer_name,
            balance,
            status
        FROM accounts
        WHERE account_number = :acc_no
        FOR UPDATE
    ");

    $accStmt->execute([
        ":acc_no" => $accountNumber
    ]);

    $account = $accStmt->fetch(PDO::FETCH_ASSOC);

    if (!$account) {
        $pdo->rollBack();

        sendResponse(
            false,
            "Account not found.",
            ["code" => "ERR_ACCOUNT_NOT_FOUND"],
            404
        );
    }

    // 6. Check Account Status

    if ($account["status"] !== "ACTIVE") {
        $pdo->rollBack();

        sendResponse(
            false,
            "This account is not active.",
            ["code" => "ERR_ACCOUNT_INACTIVE"],
            400
        );
    }

    // 7. Check Available Balance

    $currentBalance = (float)$account["balance"];

    $formattedAmount = number_format($amount, 2, ".", "");

    if ($currentBalance < $amount) {

        $reason = "Insufficient account balance for withdrawal.";

        // Record failed transaction
        // failure_reason removed because the column
        // does not exist in your transactions table.

        $failStmt = $pdo->prepare("
            INSERT INTO transactions (
                transaction_id,
                transaction_type,
                from_account,
                to_account,
                amount,
                status
            )
            VALUES (
                :txn_id,
                'WITHDRAWAL',
                :from_acc,
                NULL,
                :amount,
                'FAILED'
            )
        ");

        $failStmt->execute([
            ":txn_id" => $txnId,
            ":from_acc" => $accountNumber,
            ":amount" => $formattedAmount
        ]);

        // Balance remains unchanged

        $pdo->commit();

        sendResponse(
            false,
            $reason,
            [
                "code" => "ERR_INSUFFICIENT_FUNDS",
                "transaction_id" => $txnId,
                "available_balance" => round($currentBalance, 2),
                "requested_amount" => (float)$formattedAmount
            ],
            422
        );
    }

    // 8. Calculate New Balance

    $newBalance = round($currentBalance - $amount, 2);

    $formattedNewBalance = number_format(
        $newBalance,
        2,
        ".",
        ""
    );

    // 9. Update Account Balance

    $updateStmt = $pdo->prepare("
        UPDATE accounts
        SET balance = :balance
        WHERE id = :id
    ");

    $updateStmt->execute([
        ":balance" => $formattedNewBalance,
        ":id" => $account["id"]
    ]);


    // 10. Insert Successful Transaction

    $txnStmt = $pdo->prepare("
        INSERT INTO transactions (
            transaction_id,
            transaction_type,
            from_account,
            to_account,
            amount,
            status
        )
        VALUES (
            :txn_id,
            'WITHDRAWAL',
            :from_acc,
            NULL,
            :amount,
            'SUCCESS'
        )
    ");

    $txnStmt->execute([
        ":txn_id" => $txnId,
        ":from_acc" => $accountNumber,
        ":amount" => $formattedAmount
    ]);


    // 11. Insert Ledger Entry

    $ledgerStmt = $pdo->prepare("
        INSERT INTO ledger_entries (
            transaction_id,
            account_number,
            entry_type,
            amount,
            balance_after,
            description
        )
        VALUES (
            :txn_id,
            :acc_no,
            'DEBIT',
            :amount,
            :balance_after,
            :description
        )
    ");

    $ledgerStmt->execute([
        ":txn_id" => $txnId,
        ":acc_no" => $accountNumber,
        ":amount" => $formattedAmount,
        ":balance_after" => $formattedNewBalance,
        ":description" => "Withdrawal from {$accountNumber}"
    ]);

    // 12. Commit Transaction


    $pdo->commit();

    sendResponse(
        true,
        "Withdrawal completed successfully.",
        [
            "transaction_id" => $txnId,
            "type" => "WITHDRAWAL",
            "account_number" => $accountNumber,
            "customer_name" => $account["customer_name"],
            "amount" => (float)$formattedAmount,
            "new_balance" => (float)$formattedNewBalance
        ],
        201
    );

} catch (PDOException $e) {

    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }

    error_log(
        "Withdrawal Database Error [" .
        ($txnId ?? "UNKNOWN") .
        "]: " . $e->getMessage()
    );

    // Duplicate transaction ID fallback

    if (
        $e->getCode() === "23000" ||
        (isset($e->errorInfo[1]) &&
        (int)$e->errorInfo[1] === 1062)
    ) {
        sendResponse(
            false,
            "Transaction ID has already been used.",
            [
                "code" => "ERR_DUPLICATE_TXN_ID",
                "transaction_id" => $txnId
            ],
            409
        );
    }

    sendResponse(
        false,
        "Unable to process withdrawal right now. Please try again.",
        ["code" => "ERR_DB_FAILURE"],
        500
    );

} catch (Throwable $e) {

    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }

    error_log(
        "Unexpected Withdrawal Error: " . $e->getMessage()
    );

    sendResponse(
        false,
        "Unexpected error occurred while processing withdrawal.",
        ["code" => "ERR_SERVER"],
        500
    );
}
