export type RecurrenceType = 'single' | 'installment' | 'monthly';

export interface Bank {
  id: string;
  name: string;
}

export interface IncomeSource {
  id: string;
  name: string;
}

export interface ExpenseCategory {
  id: string;
  name: string;
  hasDedicatedControl: boolean; // Se true, gera uma aba (tab) exclusiva
}

export interface Investment {
  id: string;
  name: string;
}

export interface IncomeTransaction {
  id: string;
  bankId: string;
  sourceId: string;
  amountCents: number;
  description?: string;
  receivedDate: string; // YYYY-MM-DD
}

export interface ExpenseTransaction {
  id: string;
  bankId: string;
  categoryId: string;
  amountCents: number;
  description: string;
  paymentMethod: string;
  expenseDate: string; // YYYY-MM-DD
  recurrenceType: RecurrenceType;
  installmentCurrent?: number; // Ex: 1
  installmentTotal?: number;   // Ex: 2 -> exibe "01/02"
  installmentGroupId?: string;
}