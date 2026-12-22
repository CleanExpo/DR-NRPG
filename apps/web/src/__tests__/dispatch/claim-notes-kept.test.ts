/**
 * @jest-environment node
 *
 * UNI-4253: the claim's notes hold the owner's photo links and zone answers. The search for contractors must never write
 * that column, whether it finds someone or not.
 */
const db = {
  $transaction: async (work: (tx: unknown) => unknown): Promise<unknown> => work(db),
  publicClaim: { findUnique: jest.fn(), updateMany: jest.fn() },
  contractor: { findMany: jest.fn(), updateMany: jest.fn() },
  contractorMatch: { create: jest.fn(), count: jest.fn(async () => 0) },
};
jest.mock('@/lib/prisma', () => ({
  get basePrisma() {
    return db;
  },
}));
const mockAlert = jest.fn(async (..._job: unknown[]) => ({ success: true }));
jest.mock('@/lib/queue/background-jobs', () => ({ createJob: (...job: unknown[]) => mockAlert(...job) }));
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
  db.publicClaim.updateMany.mockResolvedValue({ count: 1 });
  db.contractorMatch.count.mockResolvedValue(0);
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
  const writes = db.publicClaim.updateMany.mock.calls.map(([call]) => call.data);
  expect(writes.map((data) => data.status)).toContain(status);
  for (const data of writes) expect(data).not.toHaveProperty('notes');
});

it.each([
  ['the claim is taken, closed or withdrawn', 0, 0],
  ['another search has already offered it', 1, 5],
])('offers nothing and turns no one down when %s', async (_name, moved, offers) => {
  db.contractor.findMany.mockResolvedValue([contractor]);
  db.publicClaim.updateMany.mockResolvedValue({ count: moved });
  db.contractorMatch.count.mockResolvedValue(offers);
  const output = await processContractorMatchingJob({
    claimId: 'claim_1',
    criteria: {
      serviceType: 'flood',
      location: { state: 'QLD', suburb: 'Ipswich', postcode: '4305' },
      urgency: 'urgent',
    },
  });
  expect(output).toMatchObject({ matchedContractorCount: 0, notificationJobsQueued: 0 });
  expect(db.contractorMatch.create).not.toHaveBeenCalled();
  expect(db.contractor.updateMany).not.toHaveBeenCalled();
  const [{ where }] = db.publicClaim.updateMany.mock.calls[0];
  expect(where.status.in).not.toEqual(expect.arrayContaining(['CONTRACTOR_ASSIGNED']));
  expect(where.status.in).not.toEqual(expect.arrayContaining(['CANCELLED']));
});

it('an alert that cannot be queued fails the whole search, so it is run again', async () => {
  db.contractor.findMany.mockResolvedValue([contractor]);
  mockAlert.mockResolvedValueOnce({ success: false });
  await expect(
    processContractorMatchingJob({
      claimId: 'claim_1',
      criteria: {
        serviceType: 'flood',
        location: { state: 'QLD', suburb: 'Ipswich', postcode: '4305' },
        urgency: 'urgent',
      },
    })
  ).rejects.toThrow('alert not queued');
  // Written through the same transaction as the offers, so the database takes back all of it.
  expect(mockAlert.mock.calls[0][3]).toBe(db);
});
