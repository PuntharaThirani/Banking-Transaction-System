
<?php

require_once __DIR__ . "/../config/response.php";
require_once __DIR__ . "/../config/auth.php";
require_once __DIR__ . "/../config/db.php";
require_once __DIR__ . "/generate_txn_id.php";

requireMethod("POST");
requireCustomer();

// 1. Get Input

$input = getJsonInput();

if (empty($input) && !empty($_POST)) {
    $input = $_POST;
}

$senderAccount = trim((string)($input["sender_account"] ?? ""));
$receiverAccount = trim((string)($input["receiver_account"] ?? ""));
$rawAmount = $input["amount"] ?? null;
$customTxnId = trim((string)($input["transaction_id"] ?? ""));

$txnId = null;
$amount = 0;
$formattedAmount = "0.00";


// 2. Validate Accounts

if (
    $senderAccount === "" ||
    !preg_match('/^[A-Za-z0-9-]{4,16}$/', $senderAccount)
) {
    sendResponse(
        false,
        "Valid sender account number is required.",
        ["code" => "ERR_INVALID_ACCOUNT"],
        400
    );
}

if (
    $receiverAccount === "" ||
    !preg_match('/^[A-Za-z0-9-]{4,16}$/', $receiverAccount)
) {
    sendResponse(
        false,
        "Valid receiver account number is required.",
        ["code" => "ERR_INVALID_ACCOUNT"],
        400
    );
}

if (strcasecmp($senderAccount, $receiverAccount) === 0) {
    sendResponse(
        false,
        "Sender and receiver accounts cannot be the same.",
        ["code" => "ERR_SAME_ACCOUNT"],
        400
    );
}

// 3. Validate Amount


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
        "Transfer amount must be greater than 0.",
        ["code" => "ERR_INVALID_AMOUNT"],
        400
    );
}

$formattedAmount = number_format($amount, 2, ".", "");


// 4. Validate Transaction ID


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


// 5. Start Transfer


$senderDeducted = false;

try {

    // Logged-in customer's account ID
    $sessionAccountId = (int)$_SESSION["customer_account_id"];

    // Generate transaction ID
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
            "Transaction ID has already been used.",
            [
                "code" => "ERR_DUPLICATE_TXN_ID",
                "transaction_id" => $txnId
            ],
            409
        );
    }


    // 6. Begin Database Transaction

    $pdo->beginTransaction();

    // Lock both accounts in consistent order
    $ordered = [$senderAccount, $receiverAccount];
    sort($ordered, SORT_STRING);

    $lockStmt = $pdo->prepare("
        SELECT
            id,
            account_number,
            customer_name,
            balance,
            status
        FROM accounts
        WHERE account_number IN (:acc1, :acc2)
        ORDER BY account_number ASC
        FOR UPDATE
    ");

    $lockStmt->execute([
        ":acc1" => $ordered[0],
        ":acc2" => $ordered[1]
    ]);

    $lockedAccounts = $lockStmt->fetchAll(PDO::FETCH_ASSOC);

    $accounts = [];

    foreach ($lockedAccounts as $row) {
        $accounts[$row["account_number"]] = $row;
    }

    $sender = $accounts[$senderAccount] ?? null;
    $receiver = $accounts[$receiverAccount] ?? null;


    // 7. Verify Sender Ownership


    if (
        !$sender ||
        (int)$sender["id"] !== $sessionAccountId
    ) {
        $pdo->rollBack();

        sendResponse(
            false,
            "You are not authorized to transfer from this account.",
            ["code" => "ERR_UNAUTHORIZED_ACCOUNT"],
            403
        );
    }

    if (!$receiver) {
        $pdo->rollBack();

        sendResponse(
            false,
            "Receiver account not found.",
            ["code" => "ERR_ACCOUNT_NOT_FOUND"],
            404
        );
    }

    // 8. Check Account Status

    if ($sender["status"] !== "ACTIVE") {
        $pdo->rollBack();

        sendResponse(
            false,
            "Sender account is not active.",
            ["code" => "ERR_SENDER_INACTIVE"],
            400
        );
    }

    if ($receiver["status"] !== "ACTIVE") {
        $pdo->rollBack();

        sendResponse(
            false,
            "Receiver account is not active.",
            ["code" => "ERR_RECEIVER_INACTIVE"],
            400
        );
    }


    // 9. Check Available Balance

    $senderBalance = (float)$sender["balance"];
    $receiverBalance = (float)$receiver["balance"];

    if ($senderBalance < $amount) {

        // Record failed transaction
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
                'TRANSFER',
                :from_acc,
                :to_acc,
                :amount,
                'FAILED'
            )
        ");

        $failStmt->execute([
            ":txn_id" => $txnId,
            ":from_acc" => $senderAccount,
            ":to_acc" => $receiverAccount,
            ":amount" => $formattedAmount
        ]);

        $pdo->commit();

        sendResponse(
            false,
            "Insufficient balance in sender account.",
            [
                "code" => "ERR_INSUFFICIENT_FUNDS",
                "transaction_id" => $txnId,
                "sender_balance" => round($senderBalance, 2),
                "requested_amount" => (float)$formattedAmount
            ],
            422
        );
    }

    // 10. Calculate New Balances


    $senderNewBalance = round($senderBalance - $amount, 2);
    $receiverNewBalance = round($receiverBalance + $amount, 2);

    $formattedSenderBalance = number_format(
        $senderNewBalance, 2, ".", ""
    );

    $formattedReceiverBalance = number_format(
        $receiverNewBalance, 2, ".", ""
    );


    // 11. Deduct Sender Balance

    $deductStmt = $pdo->prepare("
        UPDATE accounts
        SET balance = :balance
        WHERE id = :id
    ");

    $deductStmt->execute([
        ":balance" => $formattedSenderBalance,
        ":id" => $sender["id"]
    ]);

    $senderDeducted = true;

    // 12. Credit Receiver Balance

    $creditStmt = $pdo->prepare("
        UPDATE accounts
        SET balance = :balance
        WHERE id = :id
    ");

    $creditStmt->execute([
        ":balance" => $formattedReceiverBalance,
        ":id" => $receiver["id"]
    ]);


    // 13. Insert Transaction Record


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
            'TRANSFER',
            :from_acc,
            :to_acc,
            :amount,
            'SUCCESS'
        )
    ");

    $txnStmt->execute([
        ":txn_id" => $txnId,
        ":from_acc" => $senderAccount,
        ":to_acc" => $receiverAccount,
        ":amount" => $formattedAmount
    ]);


    // 14. Insert Ledger Entries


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
            :entry_type,
            :amount,
            :balance_after,
            :description
        )
    ");

    // Sender debit
    $ledgerStmt->execute([
        ":txn_id" => $txnId,
        ":acc_no" => $senderAccount,
        ":entry_type" => "DEBIT",
        ":amount" => $formattedAmount,
        ":balance_after" => $formattedSenderBalance,
        ":description" => "Transfer to {$receiverAccount}"
    ]);

    // Receiver credit
    $ledgerStmt->execute([
        ":txn_id" => $txnId,
        ":acc_no" => $receiverAccount,
        ":entry_type" => "CREDIT",
        ":amount" => $formattedAmount,
        ":balance_after" => $formattedReceiverBalance,
        ":description" => "Transfer from {$senderAccount}"
    ]);


    // 15. Commit


    $pdo->commit();

    sendResponse(
        true,
        "Money transfer completed successfully.",
        [
            "transaction_id" => $txnId,
            "type" => "TRANSFER",
            "sender_account" => $senderAccount,
            "receiver_account" => $receiverAccount,
            "amount" => (float)$formattedAmount,
            "sender_new_balance" => (float)$formattedSenderBalance,
            "receiver_new_balance" => (float)$formattedReceiverBalance
        ],
        201
    );

} catch (Throwable $e) {


    // 16. Rollback


    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }

    error_log(
        "Transfer Error [" . ($txnId ?? "UNKNOWN") . "]: " .
        $e->getMessage()
    );


    // 17. Record Failed / Rolled Back Attempt


    $wasRolledBack = $senderDeducted;

    $failureStatus = $wasRolledBack
        ? "ROLLED_BACK"
        : "FAILED";

    if ($txnId !== null) {
        try {

            $auditStmt = $pdo->prepare("
                INSERT IGNORE INTO transactions (
                    transaction_id,
                    transaction_type,
                    from_account,
                    to_account,
                    amount,
                    status
                )
                VALUES (
                    :txn_id,
                    'TRANSFER',
                    :from_acc,
                    :to_acc,
                    :amount,
                    :status
                )
            ");

            $auditStmt->execute([
                ":txn_id" => $txnId,
                ":from_acc" => $senderAccount,
                ":to_acc" => $receiverAccount,
                ":amount" => $formattedAmount,
                ":status" => $failureStatus
            ]);

        } catch (Throwable $auditError) {
            error_log(
                "Transfer Audit Error: " . $auditError->getMessage()
            );
        }
    }


    // 18. Get Latest Balances


    $latestSenderBalance = null;
    $latestReceiverBalance = null;

    try {

        $balanceStmt = $pdo->prepare("
            SELECT account_number, balance
            FROM accounts
            WHERE account_number IN (:sender, :receiver)
        ");

        $balanceStmt->execute([
            ":sender" => $senderAccount,
            ":receiver" => $receiverAccount
        ]);

        foreach ($balanceStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {

            if ($row["account_number"] === $senderAccount) {
                $latestSenderBalance = (float)$row["balance"];
            }

            if ($row["account_number"] === $receiverAccount) {
                $latestReceiverBalance = (float)$row["balance"];
            }
        }

    } catch (Throwable $balanceError) {
        error_log(
            "Transfer Balance Read Error: " . $balanceError->getMessage()
        );
    }

    sendResponse(
        false,
        $wasRolledBack
            ? "Transfer failed and was rolled back. Sender balance is unchanged."
            : "Unable to process money transfer. No balance was changed.",
        [
            "code" => $wasRolledBack
                ? "ERR_ROLLBACK_COMPLETED"
                : "ERR_DB_FAILURE",
            "rolled_back" => $wasRolledBack,
            "transaction_id" => $txnId,
            "sender_balance" => $latestSenderBalance,
            "receiver_balance" => $latestReceiverBalance
        ],
        500
    );
}
