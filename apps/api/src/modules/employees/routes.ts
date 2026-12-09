import { httpErrors } from '@fastify/sensible';
import {
  AssigneeList,
  CreateEmployeeRequest,
  EmployeeListQuery,
  EmployeePage,
  EmployeeResponse,
  IdParam,
  SetEmployeePasswordRequest,
  UpdateEmployeeRequest,
} from '@residencia/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { isUniqueViolation, withCompany } from '../../db';
import { accountOf } from '../../plugins/auth';
import { can } from '../auth/account';
import { companyOf } from '../../plugins/company';
import { recordAuditEvent } from '../reports/audit';
import {
  createEmployee,
  listAssignees,
  listEmployees,
  setEmployeePassword,
  updateEmployee,
} from './employees';

// Everything under /api/admin/ needs INSTALLATION_CONFIGURE; the access hook enforces it on the
// route pattern, and each route says so too.
const access = { permission: 'INSTALLATION_CONFIGURE' } as const;

export const employeeRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/api/company/assignees',
    {
      config: { access: 'authenticated' },
      schema: { response: { 200: AssigneeList } },
    },
    async (request) => {
      try {
        const account = accountOf(request);
        if (
          account.kind !== 'EMPLOYEE' ||
          (!can(account, 'TICKET_ASSIGN') && !can(account, 'STAFF_VIEW'))
        ) {
          throw httpErrors.forbidden('Access denied');
        }
        return await withCompany(app.db, companyOf(request).id, (tx) => listAssignees(tx, account));
      } catch (err) {
        request.log.error(err, 'Failed in /api/company/assignees');
        throw err;
      }
    },
  );

  app.get(
    '/api/admin/employees',
    {
      config: { access },
      schema: { querystring: EmployeeListQuery, response: { 200: EmployeePage } },
    },
    async (request) =>
      withCompany(app.db, companyOf(request).id, (tx) => listEmployees(tx, request.query)),
  );

  app.post(
    '/api/admin/employees',
    {
      config: { access },
      schema: { body: CreateEmployeeRequest, response: { 201: EmployeeResponse } },
    },
    async (request, reply) => {
      const companyId = companyOf(request).id;
      try {
        const created = await withCompany(app.db, companyId, async (tx) => {
          const employee = await createEmployee(tx, companyId, request.body);
          await recordAuditEvent(tx, companyId, {
            employeeId: accountOf(request).id,
            action: 'EMPLOYEE_CREATED',
            targetType: 'EMPLOYEE',
            targetId: employee.id,
            metadata: {
              name: employee.name,
              roleId: employee.roleId,
              sectorId: employee.sectorId,
              enabled: employee.enabled,
            },
          });
          return employee;
        });
        return await reply.code(201).send(created);
      } catch (error) {
        if (isUniqueViolation(error, 'employee_cpf_unique')) {
          throw httpErrors.conflict('An employee with this CPF already exists in this company');
        }
        throw error;
      }
    },
  );

  app.patch(
    '/api/admin/employees/:id',
    {
      config: { access },
      schema: { params: IdParam, body: UpdateEmployeeRequest, response: { 200: EmployeeResponse } },
    },
    async (request) => {
      const companyId = companyOf(request).id;
      return withCompany(app.db, companyId, async (tx) => {
        const updated = await updateEmployee(tx, companyId, request.params.id, request.body);
        await recordAuditEvent(tx, companyId, {
          employeeId: accountOf(request).id,
          action: 'EMPLOYEE_UPDATED',
          targetType: 'EMPLOYEE',
          targetId: updated.id,
          metadata: {
            name: updated.name,
            roleId: updated.roleId,
            sectorId: updated.sectorId,
            enabled: updated.enabled,
          },
        });
        return updated;
      });
    },
  );

  // The password is never echoed, logged or audited; the audit entry records only that it was set.
  app.put(
    '/api/admin/employees/:id/password',
    {
      config: { access },
      schema: {
        params: IdParam,
        body: SetEmployeePasswordRequest,
        response: { 200: EmployeeResponse },
      },
    },
    async (request) => {
      const companyId = companyOf(request).id;
      return withCompany(app.db, companyId, async (tx) => {
        const updated = await setEmployeePassword(tx, request.params.id, request.body);
        await recordAuditEvent(tx, companyId, {
          employeeId: accountOf(request).id,
          action: 'EMPLOYEE_PASSWORD_SET',
          targetType: 'EMPLOYEE',
          targetId: updated.id,
          metadata: { name: updated.name },
        });
        return updated;
      });
    },
  );
};
