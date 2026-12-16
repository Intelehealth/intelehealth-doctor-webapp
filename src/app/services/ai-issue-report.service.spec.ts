import { toMedicationPanelSuggestion } from './ai-issue-report.service';

describe('toMedicationPanelSuggestion', () => {
  const regimenMed = {
    name: 'Clotrimazole Cream',
    dosage: 'thin layer affected area',
    regimen: { dose: 'thin layer affected area', type: 'fixed_course', duration: { unit: 'weeks', value: '4', maximum: 4, minimum: 2, source_text: '2-4 weeks' }, frequency: '2-3 times daily', schema_version: 'regimen-v1' },
    frequency: '2-3 times daily',
    rationale: 'Antifungal for suspected tinea.\nAddresses: Itchy skin',
    confidence: 'high',
    rank: '1'
  };
  const marathiMed = { medication: 'Benzoyl Peroxide Gel', name: 'Benzoyl Peroxide Gel', rationale: "related to 'chehऱ्यावर kaale daag' - dark spots", duration: '', rank: '2' };

  beforeEach(() => spyOn(console, 'warn'));

  it('wraps the raw medication objects unchanged', () => {
    const result = toMedicationPanelSuggestion([regimenMed, marathiMed], 'v1');
    expect(result).toEqual({ medications: [regimenMed, marathiMed] });
    expect(result!.medications[0]).toBe(regimenMed);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('survives JSON serialisation as an object, not an array', () => {
    const body = JSON.parse(JSON.stringify({ raw_suggestion: toMedicationPanelSuggestion([regimenMed]) }));
    expect(Array.isArray(body.raw_suggestion)).toBeFalse();
    expect(body.raw_suggestion.medications[0].regimen.duration.source_text).toBe('2-4 weeks');
  });

  [undefined, null, '', 0, false, 'Paracetamol', '[{"name":"x"}]', { name: 'x' }].forEach(input => {
    it(`returns undefined and logs for non-array input ${JSON.stringify(input)}`, () => {
      expect(toMedicationPanelSuggestion(input, 'v1')).toBeUndefined();
      expect(console.warn).toHaveBeenCalled();
    });
  });

  it('returns undefined and logs for an empty list', () => {
    expect(toMedicationPanelSuggestion([], 'v1')).toBeUndefined();
    expect(console.warn).toHaveBeenCalled();
  });

  it('returns undefined when every entry is malformed', () => {
    expect(toMedicationPanelSuggestion([null, undefined, '', 'x', 3, []], 'v1')).toBeUndefined();
    expect(console.warn).toHaveBeenCalled();
  });

  it('drops malformed entries, keeps valid ones and logs the count', () => {
    expect(toMedicationPanelSuggestion([null, regimenMed, 'x', []], 'v1')).toEqual({ medications: [regimenMed] });
    expect(console.warn).toHaveBeenCalledWith('[ai-issue-report] dropped malformed medication entries', { visitUuid: 'v1', dropped: 3 });
  });

  it('logs ids only, never medication content', () => {
    toMedicationPanelSuggestion([null, regimenMed], 'v1');
    const logged = JSON.stringify((console.warn as jasmine.Spy).calls.allArgs());
    expect(logged).not.toContain('Clotrimazole');
  });
});
