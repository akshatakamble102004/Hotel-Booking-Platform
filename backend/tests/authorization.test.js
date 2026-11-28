const path = require('path');
const fs = require('fs');
const os = require('os');
const { api, resetDb, createUser, sequelize } = require('./helpers');

beforeAll(resetDb);
afterAll(() => sequelize.close());

function tempFile(name, content) {
  const p = path.join(os.tmpdir(), name);
  fs.writeFileSync(p, content);
  return p;
}

describe('role-based authorization', () => {
  test('travellers cannot use manager or admin APIs', async () => {
    const t = await createUser('TRAVELLER');
    expect((await api().get('/api/manager/hotels').set(t.auth)).status).toBe(403);
    expect((await api().get('/api/admin/kyc').set(t.auth)).status).toBe(403);
  });

  test('managers cannot use admin or traveller-only APIs', async () => {
    const m = await createUser('MANAGER');
    expect((await api().get('/api/admin/kyc').set(m.auth)).status).toBe(403);
    expect((await api().post('/api/bookings').set(m.auth).send({ quoteToken: 'x'.repeat(30) })).status).toBe(403);
  });

  test('a PENDING manager is blocked from manager features but can see KYC status', async () => {
    const m = await createUser('MANAGER', { managerStatus: 'PENDING' });
    const res = await api().get('/api/manager/hotels').set(m.auth);
    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/KYC/);
    expect((await api().get('/api/manager/kyc').set(m.auth)).status).toBe(200);
  });
});

describe('KYC workflow', () => {
  const pdf = tempFile('id.pdf', '%PDF-1.4 test document');
  const fakePdf = tempFile('fake.pdf', 'not really a pdf');

  test('upload -> admin approve -> manager gains access; documents stay private', async () => {
    const m = await createUser('MANAGER', { managerStatus: 'PENDING' });
    const admin = await createUser('ADMIN');
    const other = await createUser('MANAGER');

    const submit = await api().post('/api/kyc').set(m.auth)
      .field('fullName', 'Test Manager').field('phone', '+66 812345678').field('businessName', 'Test Co')
      .field('propertyAddress', '1 Test Road, Bangkok')
      .attach('idDocument', pdf, { contentType: 'application/pdf' })
      .attach('propertyDocument', pdf, { contentType: 'application/pdf' });
    expect(submit.status).toBe(201);
    const id = submit.body.data.id;

    // Documents are not under any static path and require ADMIN or the owner.
    expect((await api().get(`/api/kyc/${id}/documents/id`).set(other.auth)).status).toBe(403);
    const doc = await api().get(`/api/kyc/${id}/documents/id`).set(admin.auth);
    expect(doc.status).toBe(200);
    expect(doc.headers['cache-control']).toBe('no-store');

    const list = await api().get('/api/admin/kyc').set(admin.auth);
    expect(list.body.data.map((k) => k.id)).toContain(id);
    expect(list.body.data[0]).not.toHaveProperty('idDocument');

    const approve = await api().patch(`/api/admin/kyc/${id}`).set(admin.auth).send({ status: 'APPROVED' });
    expect(approve.status).toBe(200);
    expect((await api().get('/api/manager/hotels').set(m.auth)).status).toBe(200);
    expect((await api().patch(`/api/admin/kyc/${id}`).set(admin.auth).send({ status: 'REJECTED', reason: 'x' })).status).toBe(409);
  });

  test('rejection requires a reason and keeps the manager blocked', async () => {
    const m = await createUser('MANAGER', { managerStatus: 'PENDING' });
    const admin = await createUser('ADMIN');
    const submit = await api().post('/api/kyc').set(m.auth)
      .field('fullName', 'Rejected Manager').field('phone', '+66 812345679').field('businessName', 'Nope Co')
      .field('propertyAddress', '2 Test Road, Bangkok')
      .attach('idDocument', pdf, { contentType: 'application/pdf' })
      .attach('propertyDocument', pdf, { contentType: 'application/pdf' });
    expect((await api().patch(`/api/admin/kyc/${submit.body.data.id}`).set(admin.auth).send({ status: 'REJECTED' })).status).toBe(400);
    await api().patch(`/api/admin/kyc/${submit.body.data.id}`).set(admin.auth).send({ status: 'REJECTED', reason: 'Blurry ID' });
    expect((await api().get('/api/manager/hotels').set(m.auth)).status).toBe(403);
  });

  test('files whose content does not match their type are refused', async () => {
    const m = await createUser('MANAGER', { managerStatus: 'PENDING' });
    const res = await api().post('/api/kyc').set(m.auth)
      .field('fullName', 'Sneaky').field('phone', '+66 812345670').field('businessName', 'Sneaky Co')
      .field('propertyAddress', '3 Test Road, Bangkok')
      .attach('idDocument', fakePdf, { contentType: 'application/pdf' })
      .attach('propertyDocument', pdf, { contentType: 'application/pdf' });
    expect(res.status).toBe(400);
  });
});
