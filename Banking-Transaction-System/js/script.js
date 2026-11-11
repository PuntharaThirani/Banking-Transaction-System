
import { getBankData } from "./storage.js";

import {
    createAccount,
    deposit,
    withdraw
} from "./accounts.js";


// Display result messages
function showMessage(message, success) {

    const result = document.getElementById("resultMessage");

    result.textContent = message;

    result.className = success ? "success" : "error";
}


// Refresh account table
function loadDashboard() {

    const data = getBankData();

    const accounts = data.accounts;

    const totalBalance = accounts.reduce(
        (total, account) => total + account.balance,
        0
    );

    document.getElementById("totalAccounts").textContent =
        accounts.length;

    document.getElementById("totalBalance").textContent =
        "Rs. " + totalBalance.toLocaleString("en-US");

    document.getElementById("totalTransactions").textContent =
        data.transactions.length;

    const accountTable = document.getElementById("accountTable");

    accountTable.innerHTML = "";

    accounts.forEach(account => {

        const row = document.createElement("tr");

        const numberCell = document.createElement("td");
        const nameCell = document.createElement("td");
        const balanceCell = document.createElement("td");

        numberCell.textContent = account.accountNumber;
        nameCell.textContent = account.customerName;

        balanceCell.textContent =
            "Rs. " + account.balance.toLocaleString("en-US");

        row.append(numberCell, nameCell, balanceCell);

        accountTable.appendChild(row);
    });
}


// Create account form
document.getElementById("createAccountForm")
.addEventListener("submit", function(event) {

    event.preventDefault();

    const name = document.getElementById("customerName").value;

    const number = document.getElementById("newAccountNumber").value;

    const result = createAccount(name, number);

    showMessage(result.message, result.success);

    if (result.success) {
        this.reset();
        loadDashboard();
    }

});


// Deposit form
document.getElementById("depositForm")
.addEventListener("submit", function(event) {

    event.preventDefault();

    const account = document.getElementById("depositAccount").value;

    const amount = document.getElementById("depositAmount").value;

    const result = deposit(account, amount);

    showMessage(result.message, result.success);

    if (result.success) {
        this.reset();
        loadDashboard();
    }

});


// Withdraw form
document.getElementById("withdrawForm")
.addEventListener("submit", function(event) {

    event.preventDefault();

    const account = document.getElementById("withdrawAccount").value;

    const amount = document.getElementById("withdrawAmount").value;

    const result = withdraw(account, amount);

    showMessage(result.message, result.success);

    if (result.success) {
        this.reset();
        loadDashboard();
    }

});


// Load dashboard
loadDashboard();
