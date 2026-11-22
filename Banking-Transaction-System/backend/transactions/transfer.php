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

$senderAccount   = isset($input['sender_account']) ? trim((string) $input['sender_account']) : '';
$receiverAccount = isset($input['receiver_account']) ? trim((string) $input['receiver_account']) : '';
$rawAmount       = $input['amount'] ?? null;
$customTxnId     = isset($input['transaction_id']) ? trim((string) $input['transaction_id']) : '';
$simulateFail    = !empty($input['simulate_failure']);

if ($senderAccount === '' || !preg_match('/^[A-Za-z0-9\-]{4,16}$/', $senderAccount)) {
    logTransactionError($pdo, $customTxnId ?: null, 'ERR_INVALID_ACCOUNT', 'Invalid sender account number.', $senderAccount ?: null, $receiverAccount ?: null, is_numeric($rawAmount) ? $rawAmount : null);
    sendResponse(false, 'Valid sender account number is required.', ['code' => 'ERR_INVALID_ACCOUNT'], 400);
}

if ($receiverAccount === '' || !preg_match('/^[A-Za-z0-9\-]{4,16}$/', $receiverAccount)) {
    logTransactionError($pdo, $customTxnId ?: null, 'ERR_INVALID_ACCOUNT', 'Invalid receiver account number.', $senderAccount, $receiverAccount ?: null, is_numeric($rawAmount) ? $rawAmount : null);
    sendResponse(false, 'Valid receiver account number is required.', ['code' => 'ERR_INVALID_ACCOUNT'], 400);
}

if (strcasecmp($senderAccount, $receiverAccount) === 0) {
    logTransactionError($pdo, $customTxnId ?: null, 'ERR_SAME_ACCOUNT', 'Sender and receiver accounts cannot be the same.', $senderAccount, $receiverAccount, is_numeric($rawAmount) ? $rawAmount : null);
    sendResponse(false, 'Sender and receiver accounts cannot be the same.', ['code' => 'ERR_SAME_ACCOUNT'], 400);
}

if ($rawAmount === null || $rawAmount === '' || is_bool($rawAmount) || !is_numeric($rawAmount)) {
    logTransactionError($pdo, $customTxnId ?: null, 'ERR_INVALID_AMOUNT', 'Amount must be a valid number.', $senderAccount, $receiverAccount, null);
    sendResponse(false, 'Amount must be a valid number.', ['code' => 'ERR_INVALID_AMOUNT'], 400);
}

$amountStr = trim((string) $rawAmount);
if (!preg_match('/^\d+(\.\d{1,2})?$/', $amountStr)) {
    logTransactionError($pdo, $customTxnId ?: null, 'ERR_INVALID_AMOUNT', 'Amount cannot have more than 2 decimal places.', $senderAccount, $receiverAccount, null);
    sendResponse(false, 'Amount cannot have more than 2 decimal places.', ['code' => 'ERR_INVALID_AMOUNT'], 400);
}

$amount = (float) $amountStr;
if ($amount <= 0) {
    logTransactionError($pdo, $customTxnId ?: null, 'ERR_INVALID_AMOUNT', 'Transfer amount must be greater than 0.', $senderAccount, $receiverAccount, $amount);
    sendResponse(false, 'Transfer amount must be greater than 0.', ['code' => 'ERR_INVALID_AMOUNT'], 400);
}

if ($customTxnId !== '' && !preg_match('/^[A-Za-z0-9\-_]{3,50}$/', $customTxnId)) {
    logTransactionError($pdo, null, 'ERR_INVALID_TXN_ID', 'Invalid transaction ID format.', $senderAccount, $receiverAccount, $amount);
    sendResponse(false, 'Invalid transaction ID format.', ['code' => 'ERR_INVALID_TXN_ID'], 400);
}

$txnId = $customTxnId !== '' ? strtoupper($customTxnId) : generateTransactionId($pdo);

$dupStmt = $pdo->prepare("SELECT id, status FROM transactions WHERE transaction_id = :txn_id LIMIT 1");
$dupStmt->execute([':txn_id' => $txnId]);
if ($dupStmt->fetch()) {
    logTransactionError($pdo, $txnId, 'ERR_DUPLICATE_TXN_ID', "Duplicate transaction ID: {$txnId}", $senderAccount, $receiverAccount, $amount);
    sendResponse(false, "Transaction ID '{$txnId}' has already been used.", [
        'code'           => 'ERR_DUPLICATE_TXN_ID',
        'transaction_id' => $txnId
    ], 409);
}

$senderDeducted = false;
$formattedAmt   = number_format($amount, 2, '.', '');

try {
    $pdo->beginTransaction();

    $ordered = [$senderAccount, $receiverAccount];
    sort($ordered, SORT_STRING);

    $lockStmt = $pdo->prepare(
        "SELECT id, account_number, customer_name, balance, status
         FROM accounts
         WHERE account_number IN (:acc1, :acc2)
         ORDER BY account_number ASC
         FOR UPDATE"
    );
    $lockStmt->execute([
        ':acc1' => $ordered[0],
        ':acc2' => $ordered[1]
    ]);
    $locked = $lockStmt->fetchAll();

    $byNo = [];
    foreach ($locked as $row) {
        $byNo[$row['account_number']] = $row;
    }

    $sender   = $byNo[$senderAccount] ?? null;
    $receiver = $byNo[$receiverAccount] ?? null;

    if (!$sender) {
        $pdo->rollBack();
        logTransactionError($pdo, $txnId, 'ERR_ACCOUNT_NOT_FOUND', "Sender account '{$senderAccount}' not found.", $senderAccount, $receiverAccount, $amount);
        sendResponse(false, "Sender account '{$senderAccount}' not found.", ['code' => 'ERR_ACCOUNT_NOT_FOUND'], 404);
    }

    if (!$receiver) {
        $pdo->rollBack();
        logTransactionError($pdo, $txnId, 'ERR_ACCOUNT_NOT_FOUND', "Receiver account '{$receiverAccount}' not found.", $senderAccount, $receiverAccount, $amount);
        sendResponse(false, "Receiver account '{$receiverAccount}' not found.", ['code' => 'ERR_ACCOUNT_NOT_FOUND'], 404);
    }

    if ($sender['status'] !== 'ACTIVE') {
        $pdo->rollBack();
        $reason = "Sender account '{$senderAccount}' is {$sender['status']}.";
        logTransactionError($pdo, $txnId, 'ERR_ACCOUNT_INACTIVE', $reason, $senderAccount, $receiverAccount, $amount);
        sendResponse(false, $reason, ['code' => 'ERR_ACCOUNT_INACTIVE'], 400);
    }

    if ($receiver['status'] !== 'ACTIVE') {
        $pdo->rollBack();
        $reason = "Receiver account '{$receiverAccount}' is {$receiver['status']}.";
        logTransactionError($pdo, $txnId, 'ERR_ACCOUNT_INACTIVE', $reason, $senderAccount, $receiverAccount, $amount);
        sendResponse(false, $reason, ['code' => 'ERR_ACCOUNT_INACTIVE'], 400);
    }

    $senderBal   = (float) $sender['balance'];
    $receiverBal = (float) $receiver['balance'];

    if ($senderBal < $amount) {
        $reason = 'Insufficient balance in sender account for transfer.';
        $failTxn = $pdo->prepare(
            "INSERT INTO transactions
                (transaction_id, transaction_type, from_account, to_account, amount, status, failure_reason)
             VALUES
                (:txn_id, 'TRANSFER', :from_acc, :to_acc, :amount, 'FAILED', :reason)"
        );
        $failTxn->execute([
            ':txn_id'   => $txnId,
            ':from_acc' => $senderAccount,
            ':to_acc'   => $receiverAccount,
            ':amount'   => $formattedAmt,
            ':reason'   => $reason
        ]);

        logTransactionError($pdo, $txnId, 'ERR_INSUFFICIENT_FUNDS', $reason, $senderAccount, $receiverAccount, $amount);
        $pdo->commit();

        sendResponse(false, $reason, [
            'code'             => 'ERR_INSUFFICIENT_FUNDS',
            'transaction_id'   => $txnId,
            'sender_balance'   => (float) number_format($senderBal, 2, '.', ''),
            'receiver_balance' => (float) number_format($receiverBal, 2, '.', '')
        ], 422);
    }

    $senderNew   = round($senderBal - $amount, 2);
    $receiverNew = round($receiverBal + $amount, 2);
    $fmtSender   = number_format($senderNew, 2, '.', '');
    $fmtReceiver = number_format($receiverNew, 2, '.', '');

    $deductStmt = $pdo->prepare("UPDATE accounts SET balance = :balance WHERE id = :id");
    $deductStmt->execute([':balance' => $fmtSender, ':id' => $sender['id']]);
    $senderDeducted = true;

    if ($simulateFail) {
        throw new RuntimeException('Simulated post-deduction failure for rollback test.');
    }

    $creditStmt = $pdo->prepare("UPDATE accounts SET balance = :balance WHERE id = :id");
    $creditStmt->execute([':balance' => $fmtReceiver, ':id' => $receiver['id']]);

    $txnStmt = $pdo->prepare(
        "INSERT INTO transactions
            (transaction_id, transaction_type, from_account, to_account, amount, status, failure_reason)
         VALUES
            (:txn_id, 'TRANSFER', :from_acc, :to_acc, :amount, 'SUCCESS', NULL)"
    );
    $txnStmt->execute([
        ':txn_id'   => $txnId,
        ':from_acc' => $senderAccount,
        ':to_acc'   => $receiverAccount,
        ':amount'   => $formattedAmt
    ]);

    $ledgerStmt = $pdo->prepare(
        "INSERT INTO ledger_entries
            (transaction_id, account_number, entry_type, amount, balance_after, description)
         VALUES
            (:txn_id, :acc_no, :entry_type, :amount, :balance_after, :description)"
    );
    $ledgerStmt->execute([
        ':txn_id'        => $txnId,
        ':acc_no'        => $senderAccount,
        ':entry_type'    => 'DEBIT',
        ':amount'        => $formattedAmt,
        ':balance_after' => $fmtSender,
        ':description'   => "Transfer to {$receiverAccount}"
    ]);
    $ledgerStmt->execute([
        ':txn_id'        => $txnId,
        ':acc_no'        => $receiverAccount,
        ':entry_type'    => 'CREDIT',
        ':amount'        => $formattedAmt,
        ':balance_after' => $fmtReceiver,
        ':description'   => "Transfer from {$senderAccount}"
    ]);

    $pdo->commit();

    sendResponse(true, 'Money transfer completed successfully.', [
        'transaction_id'       => $txnId,
        'type'                 => 'TRANSFER',
        'sender_account'       => $senderAccount,
        'receiver_account'     => $receiverAccount,
        'amount'               => (float) $formattedAmt,
        'sender_new_balance'   => (float) $fmtSender,
        'receiver_new_balance' => (float) $fmtReceiver
    ], 201);

} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }

    if ($e instanceof PDOException && ($e->getCode() === '23000' || (isset($e->errorInfo[1]) && (int) $e->errorInfo[1] === 1062))) {
        logTransactionError($pdo, $txnId, 'ERR_DUPLICATE_TXN_ID', "Duplicate transaction ID on commit: {$txnId}", $senderAccount, $receiverAccount, $amount);
        sendResponse(false, "Transaction ID '{$txnId}' has already been used.", [
            'code'           => 'ERR_DUPLICATE_TXN_ID',
            'transaction_id' => $txnId
        ], 409);
    }

    $wasRolledBack = $senderDeducted;
    $code          = $wasRolledBack ? 'ERR_ROLLBACK_COMPLETED' : 'ERR_DB_FAILURE';
    $reason        = $wasRolledBack
        ? 'Transfer failed after sender deduction and was rolled back.'
        : 'Transfer failed due to a database error.';

    error_log("Transfer error [{$txnId}]: " . $e->getMessage());

    try {
        $auditStmt = $pdo->prepare(
            "INSERT IGNORE INTO transactions
                (transaction_id, transaction_type, from_account, to_account, amount, status, failure_reason)
             VALUES
                (:txn_id, 'TRANSFER', :from_acc, :to_acc, :amount, :status, :reason)"
        );
        $auditStmt->execute([
            ':txn_id'   => $txnId,
            ':from_acc' => $senderAccount,
            ':to_acc'   => $receiverAccount,
            ':amount'   => $formattedAmt,
            ':status'   => $wasRolledBack ? 'ROLLED_BACK' : 'FAILED',
            ':reason'   => $reason
        ]);
    } catch (Throwable $auditEx) {
        error_log("Transfer audit error [{$txnId}]: " . $auditEx->getMessage());
    }

    logTransactionError($pdo, $txnId, $code, $reason, $senderAccount, $receiverAccount, $amount);

    $balStmt = $pdo->prepare("SELECT account_number, balance FROM accounts WHERE account_number IN (:s, :r)");
    $balStmt->execute([':s' => $senderAccount, ':r' => $receiverAccount]);
    $latest = [];
    foreach ($balStmt->fetchAll() as $b) {
        $latest[$b['account_number']] = (float) $b['balance'];
    }

    sendResponse(false, $wasRolledBack
        ? 'Transfer failed after sender deduction and was rolled back. Sender balance is unchanged.'
        : 'Unable to process money transfer right now.', [
        'code'             => $code,
        'rolled_back'      => $wasRolledBack,
        'transaction_id'   => $txnId,
        'sender_balance'   => $latest[$senderAccount] ?? null,
        'receiver_balance' => $latest[$receiverAccount] ?? null
    ], 500);
}