
<?php

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../config/response.php';
require_once __DIR__ . '/../config/auth.php';

requireMethod('GET');
startSecureSession();


  // 1. SESSION CHECK

$isAdmin = isset($_SESSION['admin_id']);
$isCustomer = isset($_SESSION['customer_account_id']);

if (!$isAdmin && !$isCustomer) {
    sendResponse(
        false,
        'Unauthorized. Please login first.',
        ['code' => 'UNAUTHORIZED'],
        401
    );
}

try {

       //2. IDENTIFY TARGET ACCOUNT

    $targetAccountNo = '';
    $customer = null;

    if ($isCustomer) {

        // CUSTOMER ACCOUNT
        $accId = (int) $_SESSION['customer_account_id'];

        $stmtAcc = $pdo->prepare("
            SELECT
                id,
                account_number,
                customer_name,
                email,
                account_type,
                balance,
                opening_date
            FROM accounts
            WHERE id = ?
            LIMIT 1
        ");

        $stmtAcc->execute([$accId]);

        $customer = $stmtAcc->fetch(PDO::FETCH_ASSOC);

        if (!$customer) {
            sendResponse(
                false,
                'Customer account not found.',
                ['code' => 'ERR_ACCOUNT_NOT_FOUND'],
                404
            );
        }

        $targetAccountNo = $customer['account_number'];

    } elseif ($isAdmin) {

        // ADMIN ACCOUNT
        $targetAccountNo = trim(
            $_GET['account_number'] ?? ''
        );

        if ($targetAccountNo === '') {
            sendResponse(
                false,
                'Account number is required for statement generation.',
                ['code' => 'ERR_INVALID_ACCOUNT'],
                400
            );
        }

        $stmtAcc = $pdo->prepare("
            SELECT
                id,
                account_number,
                customer_name,
                email,
                account_type,
                balance,
                opening_date
            FROM accounts
            WHERE account_number = ?
            LIMIT 1
        ");

        $stmtAcc->execute([$targetAccountNo]);

        $customer = $stmtAcc->fetch(PDO::FETCH_ASSOC);

        if (!$customer) {
            sendResponse(
                false,
                'Account not found.',
                ['code' => 'ERR_ACCOUNT_NOT_FOUND'],
                404
            );
        }
    }

   
     //  3. DATE RANGE

    $defaultFrom = date('Y-m-01');
    $defaultTo = date('Y-m-d');

    $fromDateStr = trim(
        $_GET['from_date'] ?? $defaultFrom
    );

    $toDateStr = trim(
        $_GET['to_date'] ?? $defaultTo
    );

    // Validate date format and actual calendar date
    $validDate = function ($date) {

        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
            return false;
        }

        $parts = explode('-', $date);

        return checkdate(
            (int) $parts[1],
            (int) $parts[2],
            (int) $parts[0]
        );
    };

    if (
        !$validDate($fromDateStr) ||
        !$validDate($toDateStr)
    ) {
        sendResponse(
            false,
            'Invalid date format. Expected YYYY-MM-DD.',
            ['code' => 'ERR_INVALID_DATE'],
            400
        );
    }

    if ($fromDateStr > $toDateStr) {
        sendResponse(
            false,
            'From date cannot be after To date.',
            ['code' => 'ERR_INVALID_DATE_RANGE'],
            400
        );
    }

    $fromStart = $fromDateStr . ' 00:00:00';

    // Exclusive upper boundary includes the entire To date.
    $toEnd = date(
        'Y-m-d H:i:s',
        strtotime($toDateStr . ' +1 day')
    );


     //  4. CALCULATE OPENING BALANCE

    // Find the latest ledger balance before the selected period.
    $openStmt = $pdo->prepare("
        SELECT balance_after
        FROM ledger_entries
        WHERE account_number = ?
          AND created_at < ?
        ORDER BY created_at DESC, id DESC
        LIMIT 1
    ");

    $openStmt->execute([
        $targetAccountNo,
        $fromStart
    ]);

    $prevBalance = $openStmt->fetchColumn();

    if ($prevBalance !== false) {

        $openingBalance = (float) $prevBalance;

    } else {

        // No previous ledger entry.
        // Try to calculate opening balance from first entry in period.

        $firstStmt = $pdo->prepare("
            SELECT
                entry_type,
                amount,
                balance_after
            FROM ledger_entries
            WHERE account_number = ?
              AND created_at >= ?
              AND created_at < ?
            ORDER BY created_at ASC, id ASC
            LIMIT 1
        ");

        $firstStmt->execute([
            $targetAccountNo,
            $fromStart,
            $toEnd
        ]);

        $firstEntry = $firstStmt->fetch(PDO::FETCH_ASSOC);

        if ($firstEntry) {

            $amount = (float) $firstEntry['amount'];
            $balanceAfter = (float) $firstEntry['balance_after'];

            if ($firstEntry['entry_type'] === 'CREDIT') {

                $openingBalance = $balanceAfter - $amount;

            } else {

                $openingBalance = $balanceAfter + $amount;
            }

            if ($openingBalance < 0) {
                throw new Exception(
                    'Invalid ledger data: calculated opening balance is negative.'
                );
            }

        } else {

            // No ledger entries before or during the selected period.
            $openingBalance = 0.00;
        }
    }

   
      // 5. GET LEDGER ENTRIES

    $ledgerStmt = $pdo->prepare("
        SELECT
            l.id,
            l.transaction_id,
            l.entry_type,
            l.amount,
            l.balance_after,
            l.description,
            l.created_at,
            t.transaction_type,
            t.from_account,
            t.to_account,
            t.status
        FROM ledger_entries l
        LEFT JOIN transactions t
            ON t.transaction_id = l.transaction_id
        WHERE l.account_number = ?
          AND l.created_at >= ?
          AND l.created_at < ?
        ORDER BY l.created_at ASC, l.id ASC
    ");

    $ledgerStmt->execute([
        $targetAccountNo,
        $fromStart,
        $toEnd
    ]);

    $entries = $ledgerStmt->fetchAll(PDO::FETCH_ASSOC);

   
      // 6. CALCULATE TOTAL CREDITS AND DEBITS

    $totalCredits = 0.00;
    $totalDebits = 0.00;

    foreach ($entries as $entry) {

        $amount = (float) $entry['amount'];

        if ($entry['entry_type'] === 'CREDIT') {

            $totalCredits += $amount;

        } elseif ($entry['entry_type'] === 'DEBIT') {

            $totalDebits += $amount;
        }
    }

    $netChange = $totalCredits - $totalDebits;

       // 7. CALCULATE CLOSING BALANCE

    if (!empty($entries)) {

        $lastEntry = $entries[count($entries) - 1];

        $closingBalance = (float) $lastEntry['balance_after'];

    } else {

        $closingBalance = $openingBalance;
    }

      // 8. RETURN RESPONSE
   

    sendResponse(
        true,
        'Account statement generated successfully.',
        [

            'customer' => [

                'customer_name' =>
                    $customer['customer_name'],

                'account_number' =>
                    $customer['account_number'],

                'account_type' =>
                    $customer['account_type'],

                'email' =>
                    $customer['email'],

                'opening_date' =>
                    $customer['opening_date'],

                'current_balance' =>
                    (float) $customer['balance']
            ],

            'statement' => [

                'from_date' =>
                    $fromDateStr,

                'to_date' =>
                    $toDateStr,

                'generated_at' =>
                    date('Y-m-d H:i:s'),

                'opening_balance' =>
                    $openingBalance,

                'total_credits' =>
                    $totalCredits,

                'total_debits' =>
                    $totalDebits,

                'net_change' =>
                    $netChange,

                'closing_balance' =>
                    $closingBalance,

                'total_entries' =>
                    count($entries),

                'entries' =>
                    $entries
            ]
        ]
    );

} catch (Throwable $e) {

    error_log(
        "Statement generation error: " . $e->getMessage()
    );

    sendResponse(
        false,
        'Unable to generate statement.',
        [],
        500
    );
}
