<?php

/**
 * Generates a unique transaction ID in format: TXN-YYYY-NNNNN
 * Checks existing IDs in `transactions` table to avoid collisions.
 */
function generateTransactionId(PDO $pdo): string
{
    $year = date('Y');
    $prefix = "TXN-{$year}-";

    $stmt = $pdo->prepare(
        "SELECT transaction_id
         FROM transactions
         WHERE transaction_id LIKE :prefix
         ORDER BY id DESC
         LIMIT 1"
    );
    $stmt->execute([':prefix' => $prefix . '%']);
    $lastId = $stmt->fetchColumn();

    $nextNumber = 1;
    if ($lastId && preg_match('/^TXN-\d{4}-(\d+)$/', $lastId, $matches)) {
        $nextNumber = ((int) $matches[1]) + 1;
    }

    for ($attempt = 0; $attempt < 20; $attempt++) {
        $candidate = $prefix . str_pad((string) $nextNumber, 5, '0', STR_PAD_LEFT);

        $check = $pdo->prepare("SELECT 1 FROM transactions WHERE transaction_id = :id LIMIT 1");
        $check->execute([':id' => $candidate]);
        if (!$check->fetchColumn()) {
            return $candidate;
        }
        $nextNumber++;
    }

    // Fallback with random suffix if high contention
    return $prefix . random_int(10000, 99999);
}

/**
 * Logs an error into `error_logs` safely without breaking main transaction flow.
 */
function logTransactionError(
    PDO $pdo,
    ?string $transactionId,
    string $errorCode,
    string $message,
    ?string $fromAccount = null,
    ?string $toAccount = null,
    $amount = null
): void {
    try {
        $stmt = $pdo->prepare(
            "INSERT INTO error_logs
                (transaction_id, error_code, message, from_account, to_account, amount)
             VALUES
                (:transaction_id, :error_code, :message, :from_account, :to_account, :amount)"
        );
        $stmt->execute([
            ':transaction_id' => $transactionId,
            ':error_code'     => $errorCode,
            ':message'        => mb_substr($message, 0, 255),
            ':from_account'   => $fromAccount,
            ':to_account'     => $toAccount,
            ':amount'         => is_numeric($amount) ? number_format((float) $amount, 2, '.', '') : null,
        ]);
    } catch (Throwable $e) {
        error_log("Failed to insert into error_logs: " . $e->getMessage());
    }
}