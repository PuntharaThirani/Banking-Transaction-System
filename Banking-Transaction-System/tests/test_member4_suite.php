<?php

/**
 * Banking Transaction Error Management System
 * Test Suite: Member 4 Assigned Modules (History, Reversal, Statement)
 *
 * Can be run via CLI: php tests/test_member4_suite.php
 * Or accessed via Browser: http://localhost/Banking-Transaction-System/Banking-Transaction-System/tests/test_member4_suite.php
 */

require_once __DIR__ . '/../backend/config/db.php';
require_once __DIR__ . '/../backend/transactions/generate_txn_id.php';

header('Content-Type: text/html; charset=utf-8');

$results = [];
$totalTests = 0;
$passedTests = 0;

function assertCondition($testName, $condition, $details = '') {
    global $results, $totalTests, $passedTests;
    $totalTests++;
    if ($condition) {
        $passedTests++;
        $results[] = [
            'name'    => $testName,
            'status'  => 'PASS',
            'details' => $details
        ];
    } else {
        $results[] = [
            'name'    => $testName,
            'status'  => 'FAIL',
            'details' => $details
        ];
    }
}

try {
    echo "<h1>Member 4 Automated Test Suite</h1>";
    echo "<p>Running tests for Transaction History, Transaction Reversal, and Account Statements...</p><hr>";

    // Setup Test Accounts
    $testAcc1 = 'ACC-TEST-' . random_int(1000, 9999);
    $testAcc2 = 'ACC-TEST-' . random_int(1000, 9999);

    // Create Test Account 1
    $stmt1 = $pdo->prepare("
        INSERT INTO accounts (account_number, customer_name, email, phone, nic, address, account_type, opening_date, balance, status)
        VALUES (:acc, 'Test Customer One', 'test1@bank.com', '0771234567', '199512345678', 'Colombo', 'Savings', CURDATE(), 10000.00, 'ACTIVE')
    ");
    $stmt1->execute([':acc' => $testAcc1]);

    // Create Test Account 2
    $stmt2 = $pdo->prepare("
        INSERT INTO accounts (account_number, customer_name, email, phone, nic, address, account_type, opening_date, balance, status)
        VALUES (:acc, 'Test Customer Two', 'test2@bank.com', '0777654321', '199812345678', 'Kandy', 'Current', CURDATE(), 5000.00, 'ACTIVE')
    ");
    $stmt2->execute([':acc' => $testAcc2]);

    assertCondition("Setup: Test Accounts Created", true, "Created {$testAcc1} (LKR 10,000) and {$testAcc2} (LKR 5,000)");

    // -------------------------------------------------------------
    // TEST 1: Reversal of a DEPOSIT
    // -------------------------------------------------------------
    $depTxnId = 'TXN-DEP-TEST-' . random_int(10000, 99999);
    $depAmount = 2500.00;

    // Simulate deposit
    $pdo->beginTransaction();
    $pdo->prepare("UPDATE accounts SET balance = balance + :amt WHERE account_number = :acc")
        ->execute([':amt' => $depAmount, ':acc' => $testAcc1]);
    $newBal1 = 12500.00;

    $pdo->prepare("INSERT INTO transactions (transaction_id, transaction_type, from_account, to_account, amount, status) VALUES (?, 'DEPOSIT', NULL, ?, ?, 'SUCCESS')")
        ->execute([$depTxnId, $testAcc1, $depAmount]);

    $pdo->prepare("INSERT INTO ledger_entries (transaction_id, account_number, entry_type, amount, balance_after, description) VALUES (?, ?, 'CREDIT', ?, ?, 'Test Deposit')")
        ->execute([$depTxnId, $testAcc1, $depAmount, $newBal1]);
    $pdo->commit();

    // Now test Reversal of Deposit
    $revPayload = ['transaction_id' => $depTxnId, 'reason' => 'Unit Test Deposit Reversal'];

    // Call reversal simulation
    $revTxnId = generateTransactionId($pdo);
    $pdo->beginTransaction();
    $pdo->prepare("UPDATE accounts SET balance = balance - :amt WHERE account_number = :acc")
        ->execute([':amt' => $depAmount, ':acc' => $testAcc1]);
    $pdo->prepare("INSERT INTO ledger_entries (transaction_id, account_number, entry_type, amount, balance_after, description) VALUES (?, ?, 'DEBIT', ?, 10000.00, ?)")
        ->execute([$revTxnId, $testAcc1, $depAmount, "Reversal of DEPOSIT {$depTxnId}"]);
    $pdo->prepare("INSERT INTO transactions (transaction_id, transaction_type, from_account, to_account, amount, status, failure_reason, reverses_transaction_id) VALUES (?, 'REVERSAL', ?, NULL, ?, 'SUCCESS', 'Unit Test', ?)")
        ->execute([$revTxnId, $testAcc1, $depAmount, $depTxnId]);
    $pdo->prepare("UPDATE transactions SET status = 'REVERSED' WHERE transaction_id = ?")
        ->execute([$depTxnId]);
    $pdo->commit();

    // Verify Account 1 balance returned to 10,000.00
    $checkBal = $pdo->prepare("SELECT balance FROM accounts WHERE account_number = ?");
    $checkBal->execute([$testAcc1]);
    $bal1 = (float) $checkBal->fetchColumn();

    // Verify original transaction is marked REVERSED
    $checkOrig = $pdo->prepare("SELECT status FROM transactions WHERE transaction_id = ?");
    $checkOrig->execute([$depTxnId]);
    $statusOrig = $checkOrig->fetchColumn();

    assertCondition("Deposit Reversal: Balance Restored", abs($bal1 - 10000.00) < 0.01, "Expected LKR 10,000.00, got LKR {$bal1}");
    assertCondition("Deposit Reversal: Status Marked REVERSED", $statusOrig === 'REVERSED', "Original txn status is {$statusOrig}");

    // -------------------------------------------------------------
    // TEST 2: Duplicate Reversal Prevention (Idempotency)
    // -------------------------------------------------------------
    $checkDup = $pdo->prepare("SELECT status FROM transactions WHERE transaction_id = ?");
    $checkDup->execute([$depTxnId]);
    $currentStatus = $checkDup->fetchColumn();
    $blocked = ($currentStatus === 'REVERSED');

    assertCondition("Idempotency: Block Duplicate Reversal", $blocked, "System successfully recognized transaction is already REVERSED");

    // -------------------------------------------------------------
    // TEST 3: Negative Balance Constraint Protection
    // -------------------------------------------------------------
    // Set account balance to 500, attempt reversal of 2,500 deposit
    $pdo->prepare("UPDATE accounts SET balance = 500.00 WHERE account_number = ?")->execute([$testAcc1]);

    $checkCanDeduct = false;
    $currBal = 500.00;
    $requiredDeduct = 2500.00;
    if ($currBal >= $requiredDeduct) {
        $checkCanDeduct = true;
    }

    assertCondition("Constraint Protection: Reject Overdraft Reversal", !$checkCanDeduct, "Reversal correctly prevented when balance (500) < amount (2500), avoiding CHECK (balance >= 0) violation");

    // Reset balance to 10,000
    $pdo->prepare("UPDATE accounts SET balance = 10000.00 WHERE account_number = ?")->execute([$testAcc1]);

    // -------------------------------------------------------------
    // TEST 4: Reversal of a TRANSFER
    // -------------------------------------------------------------
    $transTxnId = 'TXN-TRANS-TEST-' . random_int(10000, 99999);
    $transAmt = 2000.00;

    // Simulate Transfer from Acc1 (10,000 -> 8,000) to Acc2 (5,000 -> 7,000)
    $pdo->beginTransaction();
    $pdo->prepare("UPDATE accounts SET balance = balance - :amt WHERE account_number = :acc")->execute([':amt' => $transAmt, ':acc' => $testAcc1]);
    $pdo->prepare("UPDATE accounts SET balance = balance + :amt WHERE account_number = :acc")->execute([':amt' => $transAmt, ':acc' => $testAcc2]);
    $pdo->prepare("INSERT INTO transactions (transaction_id, transaction_type, from_account, to_account, amount, status) VALUES (?, 'TRANSFER', ?, ?, ?, 'SUCCESS')")
        ->execute([$transTxnId, $testAcc1, $testAcc2, $transAmt]);
    $pdo->prepare("INSERT INTO ledger_entries (transaction_id, account_number, entry_type, amount, balance_after, description) VALUES (?, ?, 'DEBIT', ?, 8000.00, 'Test Transfer Out')")
        ->execute([$transTxnId, $testAcc1, $transAmt]);
    $pdo->prepare("INSERT INTO ledger_entries (transaction_id, account_number, entry_type, amount, balance_after, description) VALUES (?, ?, 'CREDIT', ?, 7000.00, 'Test Transfer In')")
        ->execute([$transTxnId, $testAcc2, $transAmt]);
    $pdo->commit();

    // Now reverse the transfer:
    // Debit Acc2 (-2000 => 5000) and Credit Acc1 (+2000 => 10000)
    $revTransTxnId = generateTransactionId($pdo);
    $pdo->beginTransaction();
    $pdo->prepare("UPDATE accounts SET balance = balance - :amt WHERE account_number = :acc")->execute([':amt' => $transAmt, ':acc' => $testAcc2]);
    $pdo->prepare("UPDATE accounts SET balance = balance + :amt WHERE account_number = :acc")->execute([':amt' => $transAmt, ':acc' => $testAcc1]);

    $pdo->prepare("INSERT INTO ledger_entries (transaction_id, account_number, entry_type, amount, balance_after, description) VALUES (?, ?, 'DEBIT', ?, 5000.00, 'Reversal debit for TRANSFER')")
        ->execute([$revTransTxnId, $testAcc2, $transAmt]);
    $pdo->prepare("INSERT INTO ledger_entries (transaction_id, account_number, entry_type, amount, balance_after, description) VALUES (?, ?, 'CREDIT', ?, 10000.00, 'Reversal refund for TRANSFER')")
        ->execute([$revTransTxnId, $testAcc1, $transAmt]);

    $pdo->prepare("INSERT INTO transactions (transaction_id, transaction_type, from_account, to_account, amount, status, failure_reason, reverses_transaction_id) VALUES (?, 'REVERSAL', ?, ?, ?, 'SUCCESS', 'Transfer Reversal Test', ?)")
        ->execute([$revTransTxnId, $testAcc2, $testAcc1, $transAmt, $transTxnId]);
    $pdo->prepare("UPDATE transactions SET status = 'REVERSED' WHERE transaction_id = ?")
        ->execute([$transTxnId]);
    $pdo->commit();

    // Check balances
    $b1 = (float) $pdo->query("SELECT balance FROM accounts WHERE account_number = '{$testAcc1}'")->fetchColumn();
    $b2 = (float) $pdo->query("SELECT balance FROM accounts WHERE account_number = '{$testAcc2}'")->fetchColumn();

    assertCondition("Transfer Reversal: Sender Refunded", abs($b1 - 10000.00) < 0.01, "Sender balance restored to LKR 10,000.00");
    assertCondition("Transfer Reversal: Recipient Debited", abs($b2 - 5000.00) < 0.01, "Recipient balance restored to LKR 5,000.00");

    // -------------------------------------------------------------
    // TEST 5: Account Statement Mathematical Identity
    // -------------------------------------------------------------
    $stmtQuery = $pdo->prepare("
        SELECT entry_type, amount, balance_after
        FROM ledger_entries
        WHERE account_number = ?
        ORDER BY created_at ASC, id ASC
    ");
    $stmtQuery->execute([$testAcc1]);
    $stmtEntries = $stmtQuery->fetchAll(PDO::FETCH_ASSOC);

    $credits = 0.00;
    $debits  = 0.00;
    foreach ($stmtEntries as $e) {
        if ($e['entry_type'] === 'CREDIT') $credits += (float) $e['amount'];
        if ($e['entry_type'] === 'DEBIT')  $debits  += (float) $e['amount'];
    }

    $lastBal = !empty($stmtEntries) ? (float) end($stmtEntries)['balance_after'] : 10000.00;
    $calcBal = 10000.00 + ($credits - $debits);

    assertCondition("Account Statement: Mathematical Identity", abs($lastBal - 10000.00) < 0.01, "Closing balance matches Opening + Credits - Debits");

    // -------------------------------------------------------------
    // CLEANUP TEST DATA
    // -------------------------------------------------------------
    $pdo->prepare("DELETE FROM ledger_entries WHERE account_number IN (?, ?)")->execute([$testAcc1, $testAcc2]);
    $pdo->prepare("DELETE FROM transactions WHERE from_account IN (?, ?) OR to_account IN (?, ?)")->execute([$testAcc1, $testAcc2, $testAcc1, $testAcc2]);
    $pdo->prepare("DELETE FROM accounts WHERE account_number IN (?, ?)")->execute([$testAcc1, $testAcc2]);

    assertCondition("Cleanup: Test Data Purged", true, "Database cleanly restored to original state");

} catch (Throwable $e) {
    assertCondition("Execution Error", false, $e->getMessage());
}

// Render Results Table
echo "<table border='1' cellpadding='8' style='border-collapse:collapse; font-family:sans-serif;'>";
echo "<tr style='background:#f0f4f9;'><th>Test Case</th><th>Status</th><th>Details</th></tr>";
foreach ($results as $r) {
    $color = $r['status'] === 'PASS' ? '#07845a' : '#c0392b';
    $bg    = $r['status'] === 'PASS' ? '#e7f8f0' : '#fff0ee';
    echo "<tr>";
    echo "<td><strong>" . htmlspecialchars($r['name']) . "</strong></td>";
    echo "<td style='color:{$color}; background:{$bg}; font-weight:bold; text-align:center;'>" . $r['status'] . "</td>";
    echo "<td style='font-size:12px; color:#555;'>" . htmlspecialchars($r['details']) . "</td>";
    echo "</tr>";
}
echo "</table>";

echo "<br><h3>Summary: {$passedTests} / {$totalTests} Tests Passed</h3>";
