<?php

// 1. INCLUDE CONFIGURATION FILES

require_once __DIR__ . "/../config/response.php";
require_once __DIR__ . "/../config/auth.php";


// 2. ALLOW ONLY POST REQUEST

requireMethod("POST");


// 3. START CUSTOMER SESSION

startSecureSession();


// 4. CHECK CUSTOMER LOGIN

if (!isset($_SESSION["customer_user_id"])) {

    sendResponse(
        false,
        "Customer is not logged in.",
        [],
        401
    );

}


// 5. CLEAR SESSION DATA

$_SESSION = [];


// 6. DELETE SESSION COOKIE

if (ini_get("session.use_cookies")) {

    $params = session_get_cookie_params();

    setcookie(
        session_name(),
        "",
        time() - 42000,
        $params["path"],
        $params["domain"],
        $params["secure"],
        $params["httponly"]
    );

}


// 7. DESTROY SESSION

session_destroy();


// 8. SEND SUCCESS RESPONSE

sendResponse(
    true,
    "Customer logged out successfully."
);

?>
