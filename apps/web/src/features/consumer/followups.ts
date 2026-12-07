import type { AgreementResponse } from '@residencia/contracts';

export function awaitsConsumer(agreement: AgreementResponse): boolean {
  return (
    agreement.status === 'PENDING' &&
    agreement.acceptances.some(
      (acceptance) => acceptance.party === 'CONSUMER' && acceptance.accepted === null,
    )
  );
}
