<?php

require_once __DIR__ . "/../config/response.php";
require_once __DIR__ . "/../config/auth.php";
require_once __DIR__ . "/../config/db.php";

requireMethod("POST");
requireAdmin();

$data = getJsonInput();

// 1. GET FORM DATA

$name = trim($data["customer_name"] ?? "");
$accountNumber = trim($data["account_number"] ?? "");
$email = strtolower(trim($data["email"] ?? ""));
$phone = trim($data["phone"] ?? "");
$nic = strtoupper(trim($data["nic"] ?? ""));
$address = trim($data["address"] ?? "");
$accountType = trim($data["account_type"] ?? "");
$openingDate = trim($data["opening_date"] ?? "");
$initialDeposit = trim((string)($data["initial_deposit"] ?? ""));

// 2. VALIDATE CUSTOMER NAME

if ($name === "") {
    sendResponse(false, "Please enter customer name.", [], 400);
}

$nameLength = mb_strlen($name);

if ($nameLength < 3 || $nameLength > 100) {
    sendResponse(false, "Customer name must be 3-100 characters.", [], 400);
}

if (!preg_match("/^[\p{L}\s.'-]+$/u", $name)) {
    sendResponse(false, "Please enter a valid customer name.", [], 400);
}

// 3. VALIDATE ACCOUNT NUMBER

if (
    $accountNumber !== "" &&
    !preg_match("/^\d{4,16}$/", $accountNumber)
) {
    sendResponse(false, "Account number must contain 4-16 digits.", [], 400);
}

// 4. VALIDATE EMAIL

if (
    $email === "" ||
    strlen($email) > 150 ||
    !filter_var($email, FILTER_VALIDATE_EMAIL)
) {
    sendResponse(false, "Please enter a valid email address.", [], 400);
}

// 5. VALIDATE PHONE

if (
    $phone === "" ||
    !preg_match("/^[0-9+\-\s()]{7,15}$/", $phone)
) {
    sendResponse(false, "Please enter a valid phone number.", [], 400);
}

// 6. VALIDATE NIC

if (
    $nic === "" ||
    !preg_match("/^(?:[0-9]{9}[VX]|[0-9]{12})$/", $nic)
) {
    sendResponse(false, "Please enter a valid NIC number.", [], 400);
}

// 7. VALIDATE ADDRESS

if ($address === "" || mb_strlen($address) > 300) {
    sendResponse(
        false,
        "Please enter a valid address (maximum 300 characters).",
        [],
        400
    );
}

// 8. VALIDATE ACCOUNT TYPe

if (!in_array($accountType, ["Savings", "Current"], true)) {
    sendResponse(false, "Please select a valid account type.", [], 400);
}

// 9. VALIDATE OPENING DATE

if ($openingDate === "") {
    sendResponse(false, "Please select an account opening date.", [], 400);
}

$date = DateTime::createFromFormat("!Y-m-d", $openingDate);

if (
    !$date ||
    $date->format("Y-m-d") !== $openingDate
) {
    sendResponse(false, "Please select a valid account opening date.", [], 400);
}

if ($openingDate > date("Y-m-d")) {
    sendResponse(false, "Opening date cannot be in the future.", [], 400);
}

// 10. VALIDATE INITIAL DEPOSIT

if (
    $initialDeposit === "" ||
    !preg_match("/^\d+(\.\d{1,2})?$/", $initialDeposit)
) {
    sendResponse(false, "Please enter a valid initial deposit.", [], 400);
}

$depositValue = (float)$initialDeposit;

if ($depositValue < 0 || $depositValue > 9999999999.99) {
    sendResponse(false, "Initial deposit amount is invalid.", [], 400);
}

$balance = number_format($depositValue, 2, ".", "");

// 11. DATABASE OPERATIONS

try {

    $pdo->beginTransaction();


    // CHECK DUPLICATE NIC AND ACCOUNT TYPE

    $nicCheck = $pdo->prepare("
        SELECT id
        FROM accounts
        WHERE nic = ?
        AND account_type = ?
        LIMIT 1
    ");

    $nicCheck->execute([$nic, $accountType]);

    if ($nicCheck->fetch()) {
        sendResponse(
            false,
            "This customer already has a $accountType account.",
            [],
            409
        );
    }

    // CHECK DUPLICATE CUSTOMER LOGIN EMAIL

    $emailCheck = $pdo->prepare("
        SELECT id
        FROM customer_users
        WHERE email = ?
        LIMIT 1
    ");

    $emailCheck->execute([$email]);

    if ($emailCheck->fetch()) {
        sendResponse(
            false,
            "This email already has a customer login account. Please use another email address.",
            [],
            409
        );
    }

    // GENERATE OR VALIDATE ACCOUNT NUMBER

    $accountCheck = $pdo->prepare("
        SELECT id
        FROM accounts
        WHERE account_number = ?
        LIMIT 1
    ");

    if ($accountNumber === "") {

        $generated = false;

        for ($i = 0; $i < 10; $i++) {

            $candidate = (string)random_int(1, 9);

            for ($j = 0; $j < 9; $j++) {
                $candidate .= (string)random_int(0, 9);
            }

            $accountCheck->execute([$candidate]);

            if (!$accountCheck->fetch()) {
                $accountNumber = $candidate;
                $generated = true;
                break;
            }
        }

        if (!$generated) {
            sendResponse(
                false,
                "Unable to generate account number. Please try again.",
                [],
                500
            );
        }

    } else {

        $accountCheck->execute([$accountNumber]);

        if ($accountCheck->fetch()) {
            sendResponse(
                false,
                "Account number already exists.",
                [],
                409
            );
        }
    }

    // 12. CREATE BANK ACCOUNT

    $stmt = $pdo->prepare("
        INSERT INTO accounts (
            account_number,
            customer_name,
            email,
            phone,
            nic,
            address,
            account_type,
            opening_date,
            balance
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ");

    $stmt->execute([
        $accountNumber,
        $name,
        $email,
        $phone,
        $nic,
        $address,
        $accountType,
        $openingDate,
        $balance
    ]);

    $accountId = (int)$pdo->lastInsertId();

    // 13. RECORD INITIAL DEPOSIT


    if ($depositValue > 0) {

        $transactionId = "TXN" . strtoupper(bin2hex(random_bytes(8)));

        $transactionStmt = $pdo->prepare("
            INSERT INTO transactions (
                transaction_id,
                transaction_type,
                from_account,
                to_account,
                account_number,
                amount,
                status
            )
            VALUES (?, 'DEPOSIT', NULL, ?, ?, ?, 'SUCCESS')
        ");

        $transactionStmt->execute([
            $transactionId,
            $accountNumber,
            $accountNumber,
            $balance
        ]);

        // CREATE LEDGER ENTRY

        $ledgerStmt = $pdo->prepare("
            INSERT INTO ledger_entries (
                transaction_id,
                account_number,
                entry_type,
                amount,
                balance_after,
                description
            )
            VALUES (?, ?, 'CREDIT', ?, ?, ?)
        ");

        $ledgerStmt->execute([
            $transactionId,
            $accountNumber,
            $balance,
            $balance,
            "Initial deposit"
        ]);
    }

    // 14. GENERATE TEMPORARY PASSWORD

    $temporaryPassword = rtrim(
        strtr(base64_encode(random_bytes(18)), "+/", "-_"),
        "="
    );

    $passwordHash = password_hash(
        $temporaryPassword,
        PASSWORD_DEFAULT
    );

    if ($passwordHash === false) {
        throw new RuntimeException("Password hashing failed.");
    }

    // 15. CREATE CUSTOMER LOGIN ACCOUNT

    $customerLoginStmt = $pdo->prepare("
        INSERT INTO customer_users (
            account_id,
            email,
            password_hash,
            must_change_password,
            is_active
        )
        VALUES (?, ?, ?, 1, 1)
    ");

    $customerLoginStmt->execute([
        $accountId,
        $email,
        $passwordHash
    ]);

    $customerUserId = (int)$pdo->lastInsertId();

    // 16. COMMIT DATABASE TRANSACTION

    $pdo->commit();

    // 17. SEND SUCCESS RESPONSE


    sendResponse(
        true,
        "Bank account and customer login created successfully.",
        [
            "account" => [
                "id" => $accountId,
                "account_number" => $accountNumber,
                "customer_name" => $name,
                "email" => $email,
                "phone" => $phone,
                "nic" => $nic,
                "address" => $address,
                "account_type" => $accountType,
                "opening_date" => $openingDate,
                "balance" => $balance
            ],

            "customer_login" => [
                "customer_user_id" => $customerUserId,
                "email" => $email,
                "temporary_password" => $temporaryPassword,
                "must_change_password" => true
            ]
        ],
        201
    );

} catch (PDOException $e) {

    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }

    error_log("Create Account Error: " . $e->getMessage());

    if ($e->getCode() === "23000") {
        sendResponse(
            false,
            "Duplicate account number, email or transaction record.",
            [],
            409
        );
    }

    sendResponse(
        false,
        "Unable to create bank account.",
        [],
        500
    );

} catch (Throwable $e) {

    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }

    error_log("Create Account Error: " . $e->getMessage());

    sendResponse(
        false,
        "An unexpected error occurred.",
        [],
        500
    );
}
