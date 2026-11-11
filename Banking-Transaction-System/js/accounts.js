
import {
    getBankData,
    saveBankData,
    findAccount,
    generateTransactionId
} from "./storage.js";

// ==================================
// 1. VALIDATE ACCOUNT
// ==================================

export function validateAccount(accountNumber) {

    if (!accountNumber || !String(accountNumber).trim()) {
        return {
            success: false,
            message: "Please enter an account number."
        };
    }

    const account = findAccount(String(accountNumber).trim());

    if (!account) {
        return {
            success: false,
            message: "Account number does not exist."
        };
    }

    return {
        success: true,
        account: account
    };
}


// ==================================
// 2. VALIDATE AMOUNT
// ==================================

export function validateAmount(amount) {

    if (
        amount === "" ||
        amount === null ||
        amount === undefined ||
        String(amount).trim() === ""
    ) {
        return {
            success: false,
            message: "Please enter a valid amount."
        };
    }

    const value = Number(amount);

    if (!Number.isFinite(value)) {
        return {
            success: false,
            message: "Please enter a valid amount."
        };
    }

    if (value <= 0) {
        return {
            success: false,
            message: "Amount must be greater than zero."
        };
    }

    // Maximum two decimal places
    if (Math.abs(value * 100 - Math.round(value * 100)) > 0.000001) {
        return {
            success: false,
            message: "Amount cannot have more than two decimal places."
        };
    }

    return {
        success: true,
        amount: Math.round(value * 100) / 100
    };
}


// ==================================
// 3. CREATE ACCOUNT
// ==================================

export function createAccount(customerName, accountNumber) {

    const name = String(customerName || "").trim();
    const number = String(accountNumber || "").trim();

    if (!name || !number) {
        return {
            success: false,
            message: "Please enter all account details."
        };
    }

    if (!/^[a-zA-Z\s.'-]+$/.test(name)) {
        return {
            success: false,
            message: "Please enter a valid customer name."
        };
    }

    if (!/^\d{4,16}$/.test(number)) {
        return {
            success: false,
            message: "Account number must contain 4-16 digits."
        };
    }

    const data = getBankData();

    const existingAccount = data.accounts.find(
        account => account.accountNumber === number
    );

    if (existingAccount) {
        return {
            success: false,
            message: "Account number already exists."
        };
    }

    const newAccount = {
        accountNumber: number,
        customerName: name,
        balance: 0,
        createdAt: new Date().toISOString()
    };

    data.accounts.push(newAccount);

    saveBankData(data);

    return {
        success: true,
        message: "Bank account created successfully.",
        account: newAccount
    };
}


// ==================================
// 4. DEPOSIT
// ==================================

export function deposit(accountNumber, amount) {

    const accountResult = validateAccount(accountNumber);

    if (!accountResult.success) {
        return accountResult;
    }

    const amountResult = validateAmount(amount);

    if (!amountResult.success) {
        return amountResult;
    }

    const data = getBankData();

    const account = data.accounts.find(
        acc => acc.accountNumber === String(accountNumber).trim()
    );

    const amountInCents = Math.round(amountResult.amount * 100);
    const balanceInCents = Math.round(account.balance * 100);

    account.balance = (balanceInCents + amountInCents) / 100;

    const transaction = {
        transactionId: generateTransactionId(),
        type: "DEPOSIT",
        fromAccount: null,
        toAccount: account.accountNumber,
        amount: amountResult.amount,
        status: "SUCCESS",
        createdAt: new Date().toISOString(),
        message: "Deposit completed successfully."
    };

    data.transactions.push(transaction);

    saveBankData(data);

    return {
        success: true,
        message: "Deposit successful.",
        balance: account.balance,
        transaction: transaction
    };
}


// ==================================
// 5. WITHDRAW
// ==================================

export function withdraw(accountNumber, amount) {

    const accountResult = validateAccount(accountNumber);

    if (!accountResult.success) {
        return accountResult;
    }

    const amountResult = validateAmount(amount);

    if (!amountResult.success) {
        return amountResult;
    }

    const data = getBankData();

    const account = data.accounts.find(
        acc => acc.accountNumber === String(accountNumber).trim()
    );

    const amountInCents = Math.round(amountResult.amount * 100);
    const balanceInCents = Math.round(account.balance * 100);

    // Check available balance
    if (amountInCents > balanceInCents) {
        return {
            success: false,
            message: "Insufficient balance. Withdrawal rejected."
        };
    }

    account.balance = (balanceInCents - amountInCents) / 100;

    const transaction = {
        transactionId: generateTransactionId(),
        type: "WITHDRAWAL",
        fromAccount: account.accountNumber,
        toAccount: null,
        amount: amountResult.amount,
        status: "SUCCESS",
        createdAt: new Date().toISOString(),
        message: "Withdrawal completed successfully."
    };

    data.transactions.push(transaction);

    saveBankData(data);

    return {
        success: true,
        message: "Withdrawal successful.",
        balance: account.balance,
        transaction: transaction
    };
}
