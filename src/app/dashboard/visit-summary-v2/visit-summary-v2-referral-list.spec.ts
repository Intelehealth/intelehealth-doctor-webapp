import { VisitSummaryV2Service } from './visit-summary-v2.service';

describe('VisitSummaryV2Service - AI referral list', () => {
  const svc: any = Object.create(VisitSummaryV2Service.prototype);
  const run = (v: any) => svc.toReferralList(v);
  const item = (extra: any) => ({ referral_to: 'Cardiology', referral_facility: 'PHC A', remark: 'chest pain', ...extra });

  beforeEach(() => spyOn(console, 'warn'));

  it('keeps items with referral_required true', () => {
    expect(run([item({ referral_required: true })])).toEqual([{ speciality: 'Cardiology', facility: 'PHC A', priority: '', reason: 'chest pain' }]);
  });
  it('drops boolean false', () => { expect(run([item({ referral_required: false })])).toEqual([]); });
  it('drops string "false" any case', () => {
    expect(run([item({ referral_required: 'false' }), item({ referral_required: 'FALSE' }), item({ referral_required: ' False ' })])).toEqual([]);
  });
  it('keeps string "true"', () => { expect(run([item({ referral_required: 'true' })]).length).toBe(1); });
  it('keeps items with missing or null flag (legacy)', () => {
    expect(run([item({}), item({ referral_required: null })]).length).toBe(2);
  });
  it('skips null and non-object items', () => {
    expect(run([null, undefined, 5, 'x', item({ referral_required: true })]).length).toBe(1);
  });
  it('returns [] for non-array values', () => {
    expect(run(null)).toEqual([]);
    expect(run(undefined)).toEqual([]);
    expect(run({})).toEqual([]);
    expect(run(7)).toEqual([]);
  });
  it('maps legacy string form', () => {
    expect(run('  Refer to cardiology ')).toEqual([{ speciality: '', facility: '', priority: '', reason: 'Refer to cardiology' }]);
  });
  it('returns [] for empty / whitespace string', () => {
    expect(run('')).toEqual([]);
    expect(run('   ')).toEqual([]);
  });
  it('ignores non-string fields', () => {
    expect(run([{ referral_required: true, referral_to: 5, referral_facility: {}, remark: 'r' }])).toEqual([{ speciality: '', facility: '', priority: '', reason: 'r' }]);
  });
});
