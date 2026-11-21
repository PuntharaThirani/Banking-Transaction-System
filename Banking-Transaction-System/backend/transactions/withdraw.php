<?php

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../config/response.php';
require_once __DIR__ . '/generate_txn_id.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    sendResponse(false, 'Only POST method is allowed.', [], 405);
}

$input = getJsonInput();
if (empty($input) && !empty($_POST)) {
    $input = $_POST;
}

$accountNumber = isset($input['account_number']) ? trim((string) $input['account_number']) : '';
$rawAmount     = $input['amount'] ?? null;
$customTxnId   = isset($input['transaction_id']) ? trim((string) $input['transaction_id']) : '';

// 1. Basic validation
if ($accountNumber === '') {
    logTransactionError($pdo, $customTxnId ?: null, 'ERR_INVALID_ACCOUNT', 'Account number is required.', null, null, $rawAmount);
    sendResponse(false, 'Account number is required.', ['code' => 'ERR_INVALID_ACCOUNT'], 400);
}

if ($rawAmount === null || $rawAmount === '' || is_bool($rawAmount) || !is_numeric($rawAmount)) {
    logTransactionError($pdo, $customTxnId ?: null, 'ERR_INVALID_AMOUNT', 'Amount must be a valid number.', $accountNumber, null, null);
    sendResponse(false, 'Amount must be a valid number.', ['code' => 'ERR_INVALID_AMOUNT'], 400);
}

$amountStr = trim((string) $rawAmount);
if (!preg_match('/^\d+(\.\d{1,2})?$/', $amountStr)) {
    logTransactionError($pdo, $customTxnId ?: null, 'ERR_INVALID_AMOUNT', 'Amount cannot have more than 2 decimal places.', $accountNumber, null, $rawAmount);
    sendResponse(false, 'Amount cannot have more than 2 decimal places.', ['code' => 'ERR_INVALID_AMOUNT'], 400);
}

$amount = (float) $amountStr;
if ($amount <= 0) {
    logTransactionError($pdo, $customTxnId ?: null, 'ERR_INVALID_AMOUNT', 'Withdrawal amount must be greater than 0.', $accountNumber, null, $amount);
    sendResponse(false, 'Withdrawal amount must be greater than 0.', ['code' => 'ERR_INVALID_AMOUNT'], 400);
}

if ($customTxnId !== '' && !preg_match('/^[A-Za-z0-9\-_]{3,50}$/', $customTxnId)) {
    logTransactionError($pdo, null, 'ERR_INVALID_TXN_ID', 'Invalid transaction ID format.', $accountNumber, null, $amount);
    sendResponse(false, 'Invalid transaction ID format.', ['code' => 'ERR_INVALID_TXN_ID'], 400);
}

// 2. Transaction ID & Duplicate Check
$txnId = $customTxnId !== '' ? strtoupper($customTxnId) : generateTransactionId($pdo);

$dupStmt = $pdo->prepare("SELECT id, status FROM transactions WHERE transaction_id = :txn_id LIMIT 1");
$dupStmt->execute([':txn_id' => $txnId]);
if ($dupStmt->fetch()) {
    logTransactionError($pdo, $txnId, 'ERR_DUPLICATE_TXN_ID', "Duplicate transaction ID: {$txnId}", $accountNumber, null, $amount);
    sendResponse(false, "Transaction ID '{$txnId}' has already been used.", [
        'code' => 'ERR_DUPLICATE_TXN_ID',
        'transaction_id' => $txnId
    ], 409);
}

// 3. Atomic transaction with row lock (FOR UPDATE)
try {
    $pdo->beginTransaction();

    $accStmt = $pdo->prepare(
        "SELECT id, account_number, customer_name, balance, status
         FROM accounts
         WHERE account_number = :acc_no
         FOR UPDATE"
    );
    $accStmt->execute([':acc_no' => $accountNumber]);
    $account = $accStmt->fetch();

    if (!$account) {
        $pdo->rollBack();
        logTransactionError($pdo, $txnId, 'ERR_ACCOUNT_NOT_FOUND', "Account '{$accountNumber}' does not exist.", $accountNumber, null, $amount);
        sendResponse(false, 'Account not found.', ['code' => 'ERR_ACCOUNT_NOT_FOUND'], 404);
    }

    if ($account['status'] !== 'ACTIVE') {
        $pdo->rollBack();
        $reason = "Account '{$accountNumber}' is {$account['status']}.";
        logTransactionError($pdo, $txnId, 'ERR_ACCOUNT_INACTIVE', $reason, $accountNumber, null, $amount);
        sendResponse(false, $reason, ['code' => 'ERR_ACCOUNT_INACTIVE'], 400);
    }

    $currentBalance = (float) $account['balance'];
    $formattedAmt   = number_format($amount, 2, '.', '');

    // Check available balance BEFORE deducting
    if ($currentBalance < $amount) {
        $reason = 'Insufficient account balance for withdrawal.';
        // Balance is untouched; record FAILED attempt in transactions & error_logs
        $failTxnStmt = $pdo->prepare(
            "INSERT INTO transactions
                (transaction_id, transaction_type, from_account, to_account, amount, status, failure_reason)
             VALUES
                (:txn_id, 'WITHDRAWAL', :from_acc, NULL, :amount, 'FAILED', :reason)"
        );
        $failTxnStmt->execute([
            ':txn_id'   => $txnId,
            ':from_acc' => $accountNumber,
            ':amount'   => $formattedAmt,
            ':reason'   => $reason
        ]);

        logTransactionError($pdo, $txnId, 'ERR_INSUFFICIENT_FUNDS', $reason, $accountNumber, null, $amount);

        $pdo->commit();

        sendResponse(false, $reason, [
            'code'              => 'ERR_INSUFFICIENT_FUNDS',
            'transaction_id'    => $txnId,
            'available_balance' => (float) number_format($currentBalance, 2, '.', ''),
            'requested_amount'  => (float) $formattedAmt
        ], 422);
    }

    $newBalance   = round($currentBalance - $amount, 2);
    $formattedNew = number_format($newBalance, 2, '.', '');

    // Deduct balance
    $updStmt = $pdo->prepare("UPDATE accounts SET balance = :balance WHERE id = :id");
    $updStmt->execute([
        ':balance' => $formattedNew,
        ':id'      => $account['id']
    ]);

    // Insert into transactions
    $txnStmt = $pdo->prepare(
        "INSERT INTO transactions
            (transaction_id, transaction_type, from_account, to_account, amount, status, failure_reason)
         VALUES
            (:txn_id, 'WITHDRAWAL', :from_acc, NULL, :amount, 'SUCCESS', NULL)"
    );
    $txnStmt->execute([
        ':txn_id'   => $txnId,
        ':from_acc' => $accountNumber,
        ':amount'   => $formattedAmt
    ]);

    // Insert into ledger_entries
    $ledgerStmt = $pdo->prepare(
        "INSERT INTO ledger_entries
            (transaction_id, account_number, entry_type, amount, balance_after, description)
         VALUES
            (:txn_id, :acc_no, 'DEBIT', :amount, :balance_after, :description)"
    );
    $ledgerStmt->execute([
        ':txn_id'        => $txnId,
        ':acc_no'        => $accountNumber,
        ':amount'        => $formattedAmt,
        ':balance_after' => $formattedNew,
        ':description'   => "Withdrawal from {$accountNumber}"
    ]);

    $pdo->commit();

    sendResponse(true, 'Withdrawal completed successfully.', [
        'transaction_id' => $txnId,
        'type'           => 'WITHDRAWAL',
        'account_number' => $accountNumber,
        'customer_name'  => $account['customer_name'],
        'amount'         => (float) $formattedAmt,
        'new_balance'    => (float) $formattedNew
    ], 201);

} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }

    if ($e->getCode() === '23000' || (isset($e->errorInfo[1]) && (int) $e->errorInfo[1] === 1062)) {
        logTransactionError($pdo, $txnId, 'ERR_DUPLICATE_TXN_ID', "Duplicate transaction ID on commit: {$txnId}", $accountNumber, null, $amount);
        sendResponse(false, "Transaction ID '{$txnId}' has already been used.", [
            'code' => 'ERR_DUPLICATE_TXN_ID',
            'transaction_id' => $txnId
        ], 409);
    }

    error_log("Withdrawal error [{$txnId}]: " . $e->getMessage());
    logTransactionError($pdo, $txnId, 'ERR_DB_FAILURE', 'Withdrawal failed due to a database error.', $accountNumber, null, $amount);
    sendResponse(false, 'Unable to process withdrawal right now. Please try again.', ['code' => 'ERR_DB_FAILURE'], 500);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log("Unexpected withdrawal error [{$txnId}]: " . $e->getMessage());
    sendResponse(false, 'Unexpected error occurred while processing withdrawal.', ['code' => 'ERR_SERVER'], 500);
}