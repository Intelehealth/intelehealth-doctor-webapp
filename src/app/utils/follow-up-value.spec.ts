import { parseFollowUpValue } from './follow-up-value';

describe('parseFollowUpValue', () => {
  const empty = { date: '', time: '', reason: '', type: '' };

  it('keeps commas inside the reason', () => {
    expect(parseFollowUpValue('2026-12-25,Time:9:00 AM,Remark:Dental caries, gingival disease, or toothache requires definitive dental assessment.')).toEqual({
      date: '2026-12-25', time: '9:00 AM', reason: 'Dental caries, gingival disease, or toothache requires definitive dental assessment.', type: ''
    });
  });

  it('reads Type after a comma-containing reason', () => {
    expect(parseFollowUpValue('2026-12-25,Time:9:00 AM,Remark:a, b, c,Type:Phone')).toEqual({
      date: '2026-12-25', time: '9:00 AM', reason: 'a, b, c', type: 'Phone'
    });
  });

  it('reads the spaced legacy format', () => {
    expect(parseFollowUpValue('2024-01-05, Time: 10:00 AM, Remark: x')).toEqual({
      date: '2024-01-05', time: '10:00 AM', reason: 'x', type: ''
    });
  });

  it('reads a value with only a date', () => {
    expect(parseFollowUpValue('2024-01-05')).toEqual({ ...empty, date: '2024-01-05' });
  });

  it('handles No', () => {
    expect(parseFollowUpValue('No')).toEqual({ ...empty, date: 'No' });
  });

  it('returns empty for empty, whitespace, null, undefined, number and object', () => {
    expect(parseFollowUpValue('')).toEqual(empty);
    expect(parseFollowUpValue('   ')).toEqual(empty);
    expect(parseFollowUpValue(null)).toEqual(empty);
    expect(parseFollowUpValue(undefined)).toEqual(empty);
    expect(parseFollowUpValue(5)).toEqual(empty);
    expect(parseFollowUpValue({})).toEqual(empty);
  });

  it('returns NA and null raw', () => {
    expect(parseFollowUpValue('2026-12-25,Time:NA,Remark:NA,Type:null')).toEqual({
      date: '2026-12-25', time: 'NA', reason: 'NA', type: 'null'
    });
  });

  it('returns empty reason when Remark is empty', () => {
    expect(parseFollowUpValue('2026-12-25,Time:9:00 AM,Remark:')).toEqual({
      date: '2026-12-25', time: '9:00 AM', reason: '', type: ''
    });
  });

  it('keeps bilingual and newline reasons', () => {
    expect(parseFollowUpValue('2026-12-25,Time:9:00 AM,Remark:बुखार, दर्द\nline2,Type:Phone')).toEqual({
      date: '2026-12-25', time: '9:00 AM', reason: 'बुखार, दर्द\nline2', type: 'Phone'
    });
  });

  it('uses the first of a repeated marker', () => {
    expect(parseFollowUpValue('2026-12-25,Remark:a,Remark:b').reason).toBe('a');
  });
});
