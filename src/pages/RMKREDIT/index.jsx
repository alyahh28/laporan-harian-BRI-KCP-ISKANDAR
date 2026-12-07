import TransactionForm from '../../components/TransactionForm.jsx';
import { TRANSACTION_FORM_CONFIG } from '../../config/transactionOptions.js';

export default function RMKREDIT({ user, onLogout, onUpdateUser }) {
  return (
    <TransactionForm
      user={user}
      onLogout={onLogout}
      onUpdateUser={onUpdateUser}
      formType="rmkredit"
      title="Relationship Manager SME"
      transactionLabel={TRANSACTION_FORM_CONFIG.rmkredit.label}
    />
  );
}
