import { randomUUID } from 'node:crypto';

import {
  MEDIATION_DEADLINE_DEFAULT_DAYS,
  type MediationSettingsResponse,
  type UpdateMediationSettingsRequest,
} from '@residencia/contracts';
import { and, eq } from 'drizzle-orm';

import type { Executor } from '../../db';
import { companyMediationSettings } from '../../db/schema';
import { assertExpectedVersion, versionConflict } from '../../lib/expected-version';

/** The company's mediation deadlines, or the defaults when it never set them. */
export async function readMediationSettings(tx: Executor): Promise<MediationSettingsResponse> {
  const [row] = await tx.select().from(companyMediationSettings).limit(1);
  return {
    responseDays: row?.responseDays ?? MEDIATION_DEADLINE_DEFAULT_DAYS,
    agreementAcceptanceDays: row?.agreementAcceptanceDays ?? MEDIATION_DEADLINE_DEFAULT_DAYS,
    version: row?.version ?? null,
  };
}

/** Replaces the deadlines. They apply to mediations forwarded and agreements proposed afterwards. */
export async function saveMediationSettings(
  tx: Executor,
  companyId: string,
  body: UpdateMediationSettingsRequest,
  now: Date,
): Promise<MediationSettingsResponse> {
  const [current] = await tx.select().from(companyMediationSettings).limit(1);
  const message = 'Mediation deadlines changed; reload and try again';
  assertExpectedVersion(body.version, current?.version ?? null, message);
  const values = {
    responseDays: body.responseDays,
    agreementAcceptanceDays: body.agreementAcceptanceDays,
    updatedAt: now,
  };
  const [saved] = current
    ? await tx
        .update(companyMediationSettings)
        .set({ ...values, version: current.version + 1 })
        .where(
          and(
            eq(companyMediationSettings.id, current.id),
            eq(companyMediationSettings.version, current.version),
          ),
        )
        .returning()
    : await tx
        .insert(companyMediationSettings)
        .values({ id: randomUUID(), version: 0, companyId, createdAt: now, ...values })
        .onConflictDoNothing({ target: companyMediationSettings.companyId })
        .returning();
  if (!saved) throw versionConflict(message);
  return {
    responseDays: saved.responseDays,
    agreementAcceptanceDays: saved.agreementAcceptanceDays,
    version: saved.version,
  };
}
