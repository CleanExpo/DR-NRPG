/**
 * @jest-environment node
 *
 * UNI-4253: the claim's notes hold the owner's photo links and zone answers. The search for contractors must never write
 * that column, whether it finds someone or not.
 */
const db = {
  publicClaim: { findUnique: jest.fn(), update: jest.fn() },
  contractor: { findMany: jest.fn(), updateMany: jest.fn() },
  contractorMatch: { create: jest.fn() },
};
jest.mock('@/lib/prisma', () => ({
  get basePrisma() {
    return db;
  },
}));
jest.mock('@/lib/queue/background-jobs', () => ({ createJob: jest.fn(async () => ({ id: 'job' })) }));
jest.mock('@/lib/claim-wizard/cert-requirements', () => ({ getRequiredCerts: () => [] }));
jest.mock('@/lib/services/dispatch-eligibility', () => ({
  isDispatchEligible: jest.fn(),
  filterDispatchEligible: async (ids: string[]) => new Set(ids),
}));

import { processContractorMatchingJob } from '@/lib/queue/processors/contractor-matching-processor';

const contractor = {
  id: 'c1',
  businessName: 'One Restorations',
  user: { id: 'u1', name: 'One', email: 'one@example.test' },
  iicrcCertifications: [],
  updatedAt: new Date('2026-10-01T00:00:00Z'),
};

const wasEnabled = process.env.NRPG_CONTRACTOR_GO_LIVE;
beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.NRPG_CONTRACTOR_GO_LIVE;
  db.publicClaim.findUnique.mockResolvedValue({
    id: 'claim_1',
    status: 'PENDING',
    priority: 'High',
    disasterType: 'flood',
    postcode: '4305',
    requiredIICRCCerts: [],
  });
  db.contractorMatch.create.mockImplementation(async ({ data }) => ({ id: 'm1', ...data }));
});
afterAll(() => {
  if (wasEnabled !== undefined) process.env.NRPG_CONTRACTOR_GO_LIVE = wasEnabled;
});

it.each([
  ['someone is found', [contractor], 'CONTRACTORS_MATCHED'],
  ['no one is found', [], 'NO_CONTRACTORS_AVAILABLE'],
])('leaves the notes alone when %s', async (_name, found, status) => {
  db.contractor.findMany.mockResolvedValue(found);
  await processContractorMatchingJob({
    claimId: 'claim_1',
    criteria: {
      serviceType: 'flood',
      location: { state: 'QLD', suburb: 'Ipswich', postcode: '4305' },
      urgency: 'urgent',
    },
  });
  const writes = db.publicClaim.update.mock.calls.map(([call]) => call.data);
  expect(writes.map((data) => data.status)).toContain(status);
  for (const data of writes) expect(data).not.toHaveProperty('notes');
});
