
<?php

require_once __DIR__ . "/../config/db.php";
require_once __DIR__ . "/../config/response.php";
require_once __DIR__ . "/generate_txn_id.php";

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    sendResponse(false, "Only POST method is allowed.", [], 405);
}

// Get input
$input = getJsonInput();

if (empty($input) && !empty($_POST)) {
    $input = $_POST;
}

$accountNumber = trim((string)($input["account_number"] ?? ""));
$rawAmount = $input["amount"] ?? null;
$customTxnId = trim((string)($input["transaction_id"] ?? ""));

$txnId = null;
$amount = 0;


// 1. Basic Validation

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

if ($amount <= 0) {
    sendResponse(
        false,
        "Deposit amount must be greater than 0.",
        ["code" => "ERR_INVALID_AMOUNT"],
        400
    );
}

if (!is_finite($amount)) {
    sendResponse(
        false,
        "Invalid deposit amount.",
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


// 2. Generate Transaction ID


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


    // 3. Start Database Transaction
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

    // Check account status
    if ($account["status"] !== "ACTIVE") {
        $pdo->rollBack();

        sendResponse(
            false,
            "This account is not active.",
            ["code" => "ERR_ACCOUNT_INACTIVE"],
            400
        );
    }


    // 4. Calculate New Balance

    $currentBalance = (float)$account["balance"];

    $newBalance = round($currentBalance + $amount, 2);

    $formattedAmount = number_format($amount, 2, ".", "");
    $formattedBalance = number_format($newBalance, 2, ".", "");


    // 5. Update Account Balance


    $updateStmt = $pdo->prepare("
        UPDATE accounts
        SET balance = :balance
        WHERE id = :id
    ");

    $updateStmt->execute([
        ":balance" => $formattedBalance,
        ":id" => $account["id"]
    ]);


    // 6. Insert Transaction Record

    // failure_reason removed because that column
    // does not exist in your transactions table.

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
            'DEPOSIT',
            NULL,
            :to_acc,
            :amount,
            'SUCCESS'
        )
    ");

    $txnStmt->execute([
        ":txn_id" => $txnId,
        ":to_acc" => $accountNumber,
        ":amount" => $formattedAmount
    ]);

    // 7. Insert Ledger Entry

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
            'CREDIT',
            :amount,
            :balance_after,
            :description
        )
    ");

    $ledgerStmt->execute([
        ":txn_id" => $txnId,
        ":acc_no" => $accountNumber,
        ":amount" => $formattedAmount,
        ":balance_after" => $formattedBalance,
        ":description" => "Deposit to {$accountNumber}"
    ]);


    // 8. Commit Transaction


    $pdo->commit();

    sendResponse(
        true,
        "Deposit completed successfully.",
        [
            "transaction_id" => $txnId,
            "type" => "DEPOSIT",
            "account_number" => $accountNumber,
            "customer_name" => $account["customer_name"],
            "amount" => (float)$formattedAmount,
            "new_balance" => (float)$formattedBalance
        ],
        201
    );

} catch (PDOException $e) {

    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }

    error_log(
        "Deposit Database Error [" . ($txnId ?? "UNKNOWN") . "]: " .
        $e->getMessage()
    );

    // Duplicate ID fallback
    if (
        $e->getCode() === "23000" ||
        (isset($e->errorInfo[1]) && (int)$e->errorInfo[1] === 1062)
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
        "Unable to process deposit right now. Please try again.",
        ["code" => "ERR_DB_FAILURE"],
        500
    );

} catch (Throwable $e) {

    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }

    error_log(
        "Unexpected Deposit Error: " . $e->getMessage()
    );

    sendResponse(
        false,
        "Unexpected error occurred while processing deposit.",
        ["code" => "ERR_SERVER"],
        500
    );
}
