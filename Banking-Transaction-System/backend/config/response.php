<?php

header("Content-Type: application/json");

function sendResponse($success, $message, $extra = [], $status = 200) {

    // Only change the HTTP status when a non-200 one is requested, so older code that
    // calls http_response_code(500) before sendResponse() keeps its status code.
    if ($status !== 200) {
        http_response_code($status);
    }

    echo json_encode(array_merge([
        "success" => $success,
        "message" => $message
    ], $extra));

    exit;
}

function getJsonInput() {

    $input = json_decode(
        file_get_contents("php://input"),
        true
    );

    return is_array($input) ? $input : [];
}