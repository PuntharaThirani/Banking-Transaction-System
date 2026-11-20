<?php

// 1. INCLUDE CONFIGURATION FILES

require_once __DIR__ . "/../config/response.php";
require_once __DIR__ . "/../config/auth.php";
require_once __DIR__ . "/../config/db.php";


// 2. ALLOW ONLY GET REQUEST
requireMethod("GET");


// 3. CHECK CUSTOMER LOGIN SESSION

requireCustomer();


try {

    // 4. GET LOGGED-IN CUSTOMER ACCOUNT ID

    // Never accept account ID from frontend.
    // Use the authenticated customer session.

    $accountId = (int) $_SESSION["customer_account_id"];


    // 5. GET CUSTOMER PROFILE INFORMATION

    $stmt = $pdo->prepare("
        SELECT
            id,
            customer_name,
            email,
            phone,
            nic,
            address,
            account_number,
            account_type,
            opening_date,
            balance
        FROM accounts
        WHERE id = :account_id
        LIMIT 1
    ");

    $stmt->execute([
        ":account_id" => $accountId
    ]);

    $customer = $stmt->fetch(PDO::FETCH_ASSOC);


    // 6. CHECK CUSTOMER ACCOUNT

    if (!$customer) {

        sendResponse(
            false,
            "Customer account not found.",
            [],
            404
        );

    }


    // 7. FORMAT CUSTOMER INFORMATION

    $profile = [

        "customer_name" => $customer["customer_name"],

        "email" => $customer["email"],

        "phone" => $customer["phone"],

        "nic" => $customer["nic"],

        "address" => $customer["address"],

        "account_number" => $customer["account_number"],

        "account_type" => $customer["account_type"],

        "opening_date" => $customer["opening_date"],

        "balance" => (float) $customer["balance"]

    ];


    // 8. SEND SUCCESS RESPONSE

    sendResponse(
        true,
        "Customer profile loaded successfully.",
        [
            "customer" => $profile
        ]
    );


} catch (PDOException $e) {

    // Do not expose database errors to customers.

    error_log(
        "Customer Profile Error: " . $e->getMessage()
    );

    sendResponse(
        false,
        "Unable to load customer profile. Please try again later.",
        [],
        500
    );

}

?>
